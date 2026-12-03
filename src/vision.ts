// On-device vision: selfie segmentation + pose + hands + frame-difference motion energy + clothing colours.
// Frames never leave the browser; only the derived features below are kept.

import {
  FilesetResolver,
  HandLandmarker,
  ImageSegmenter,
  PoseLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export interface Mask {
  width: number;
  height: number;
  /** Per-pixel person confidence, 0..1, in unmirrored video orientation. */
  data: Float32Array;
}

export type Rgb = [number, number, number];

export interface Hand {
  /** Palm centre in normalized, unmirrored video coordinates (y down). */
  x: number;
  y: number;
  landmarks: NormalizedLandmark[];
}

export interface Features {
  timestamp: number;
  mask: Mask | null;
  poses: NormalizedLandmark[][];
  peopleCount: number;
  /** Largest shoulder width as a fraction of frame height: a proxy for how close the nearest person is. */
  shoulderWidth: number;
  /** Smoothed mean luminance change inside the silhouette, 0..1. */
  motionEnergy: number;
  /** Any person has a wrist above their shoulders. */
  handsRaised: boolean;
  /** The nearest person has both wrists above their nose. */
  bothHandsRaised: boolean;
  /** Empty unless hand tracking was requested for this frame. */
  hands: Hand[];
  /** Dominant clothing colours of the nearest person (0..1 RGB, most common first), or null if unknown. */
  palette: Rgb[] | null;
}

export const emptyFeatures = (): Features => ({
  timestamp: 0,
  mask: null,
  poses: [],
  peopleCount: 0,
  shoulderWidth: 0,
  motionEnergy: 0,
  handsRaised: false,
  bothHandsRaised: false,
  hands: [],
  palette: null,
});

// Pose landmark indices (BlazePose topology).
const NOSE = 0;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;
const LEFT_HIP = 23;
const RIGHT_HIP = 24;

// Hand landmark indices: wrist and the base of each finger, averaged for the palm centre.
const PALM = [0, 5, 9, 13, 17];

const BASE = import.meta.env.BASE_URL;
const MAX_POSES = 4;
const MAX_HANDS = 4;
const MOTION_SMOOTHING = 0.3;
const PALETTE_INTERVAL_MS = 500;

type Delegate = 'GPU' | 'CPU';

async function withGpuFallback<T>(create: (delegate: Delegate) => Promise<T>): Promise<T> {
  try {
    return await create('GPU');
  } catch (err) {
    console.warn('GPU delegate failed, falling back to CPU', err);
    return create('CPU');
  }
}

export class Vision {
  private mask: Mask | null = null;
  private frame = new FrameSampler(64, 36);
  private smoothedMotion = 0;
  private palette: Rgb[] | null = null;
  private paletteAt = -Infinity;

  private constructor(
    private segmenter: ImageSegmenter,
    private pose: PoseLandmarker,
    private hands: HandLandmarker,
  ) {}

  static async create() {
    const fileset = await FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`);
    const [segmenter, pose, hands] = await Promise.all([
      withGpuFallback((delegate) =>
        ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${BASE}models/selfie_segmenter.tflite`, delegate },
          runningMode: 'VIDEO',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        }),
      ),
      withGpuFallback((delegate) =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${BASE}models/pose_landmarker_lite.task`, delegate },
          runningMode: 'VIDEO',
          numPoses: MAX_POSES,
        }),
      ),
      withGpuFallback((delegate) =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${BASE}models/hand_landmarker.task`, delegate },
          runningMode: 'VIDEO',
          numHands: MAX_HANDS,
        }),
      ),
    ]);
    return new Vision(segmenter, pose, hands);
  }

  /**
   * `timestamp` must increase on every call (MediaPipe VIDEO mode requirement).
   * Hand tracking is the most expensive model, so it only runs when `withHands` is set.
   */
  process(video: HTMLVideoElement, timestamp: number, withHands: boolean): Features {
    // The callback form runs synchronously; the mask is only valid inside it, so copy it out.
    this.segmenter.segmentForVideo(video, timestamp, (result) => {
      const m = result.confidenceMasks?.[0];
      if (!m) return;
      const data = m.getAsFloat32Array();
      if (!this.mask || this.mask.data.length !== data.length) {
        this.mask = { width: m.width, height: m.height, data: new Float32Array(data.length) };
      }
      this.mask.data.set(data);
    });

    const poses = this.pose.detectForVideo(video, timestamp).landmarks;
    const aspect = video.videoWidth / video.videoHeight;
    const widths = poses.map((p) => shoulderWidth(p, aspect));
    const nearest = widths.length ? poses[widths.indexOf(Math.max(...widths))] : null;

    const hands = withHands
      ? this.hands.detectForVideo(video, timestamp).landmarks.map((landmarks) => ({
          x: average(PALM.map((i) => landmarks[i].x)),
          y: average(PALM.map((i) => landmarks[i].y)),
          landmarks,
        }))
      : [];

    this.frame.capture(video);
    const rawMotion = this.frame.motion(this.mask);
    this.smoothedMotion += (rawMotion - this.smoothedMotion) * MOTION_SMOOTHING;

    if (!nearest) {
      this.palette = null;
    } else if (timestamp - this.paletteAt >= PALETTE_INTERVAL_MS) {
      this.paletteAt = timestamp;
      this.palette = this.frame.clothingPalette(nearest, this.mask) ?? this.palette;
    }

    return {
      timestamp,
      mask: this.mask,
      poses,
      peopleCount: poses.length,
      shoulderWidth: Math.max(0, ...widths),
      motionEnergy: this.smoothedMotion,
      handsRaised: poses.some(handRaised),
      bothHandsRaised: nearest !== null && bothHandsRaised(nearest),
      hands,
      palette: this.palette,
    };
  }
}

function average(xs: number[]) {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function visible(l: NormalizedLandmark) {
  return (l.visibility ?? 1) > 0.5;
}

function shoulderWidth(pose: NormalizedLandmark[], aspect: number) {
  const l = pose[LEFT_SHOULDER];
  const r = pose[RIGHT_SHOULDER];
  return Math.hypot((l.x - r.x) * aspect, l.y - r.y);
}

function handRaised(pose: NormalizedLandmark[]) {
  const shoulderY = Math.min(pose[LEFT_SHOULDER].y, pose[RIGHT_SHOULDER].y);
  return [pose[LEFT_WRIST], pose[RIGHT_WRIST]].some((w) => visible(w) && w.y < shoulderY);
}

function bothHandsRaised(pose: NormalizedLandmark[]) {
  const noseY = pose[NOSE].y;
  return [pose[LEFT_WRIST], pose[RIGHT_WRIST]].every((w) => visible(w) && w.y < noseY);
}

/** A small downscaled copy of the frame, used for motion energy and clothing colours. */
class FrameSampler {
  private ctx: OffscreenCanvasRenderingContext2D;
  private pixels: Uint8ClampedArray | null = null;
  private prev: Float32Array;
  private curr: Float32Array;
  private hasPrev = false;

  constructor(
    private width: number,
    private height: number,
  ) {
    this.ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    this.prev = new Float32Array(width * height);
    this.curr = new Float32Array(width * height);
  }

  capture(video: HTMLVideoElement) {
    this.ctx.drawImage(video, 0, 0, this.width, this.height);
    this.pixels = this.ctx.getImageData(0, 0, this.width, this.height).data;
  }

  /** Mean absolute luminance change since the last frame, counted only inside the silhouette when a mask is available. */
  motion(mask: Mask | null) {
    const { width: w, height: h } = this;
    const px = this.pixels!;
    let sum = 0;
    let count = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const lum = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
        this.curr[i] = lum;
        if (!this.hasPrev || !inMask(mask, x / w, y / h)) continue;
        sum += Math.abs(lum - this.prev[i]);
        count++;
      }
    }
    [this.prev, this.curr] = [this.curr, this.prev];
    this.hasPrev = true;
    return count ? sum / count : 0;
  }

  /** Dominant colours of the torso (between shoulders and hips, inside the silhouette), via a small k-means. */
  clothingPalette(pose: NormalizedLandmark[], mask: Mask | null): Rgb[] | null {
    const { width: w, height: h } = this;
    const px = this.pixels!;
    const torso = [pose[LEFT_SHOULDER], pose[RIGHT_SHOULDER], pose[LEFT_HIP], pose[RIGHT_HIP]];
    const xs = torso.map((l) => l.x);
    const top = Math.min(pose[LEFT_SHOULDER].y, pose[RIGHT_SHOULDER].y);
    // Hips are often out of frame up close; fall back to a torso-height guess below the shoulders.
    const hipsVisible = visible(pose[LEFT_HIP]) && visible(pose[RIGHT_HIP]);
    const bottom = hipsVisible ? Math.max(pose[LEFT_HIP].y, pose[RIGHT_HIP].y) : top + (Math.max(...xs) - Math.min(...xs)) * 1.5;
    // Shrink inward so arms and background at the edges don't dominate.
    const inset = (Math.max(...xs) - Math.min(...xs)) * 0.15;
    const x0 = Math.max(0, Math.min(...xs) + inset);
    const x1 = Math.min(1, Math.max(...xs) - inset);
    const y0 = Math.max(0, top + (bottom - top) * 0.1);
    const y1 = Math.min(1, bottom);
    if (x1 <= x0 || y1 <= y0) return null;

    const samples: Rgb[] = [];
    for (let y = Math.floor(y0 * h); y < Math.ceil(y1 * h); y++) {
      for (let x = Math.floor(x0 * w); x < Math.ceil(x1 * w); x++) {
        if (!inMask(mask, x / w, y / h)) continue;
        const i = (y * w + x) * 4;
        samples.push([px[i] / 255, px[i + 1] / 255, px[i + 2] / 255]);
      }
    }
    return samples.length >= 8 ? kMeans(samples, 3) : null;
  }
}

function inMask(mask: Mask | null, u: number, v: number) {
  if (!mask) return true;
  return mask.data[Math.floor(v * mask.height) * mask.width + Math.floor(u * mask.width)] >= 0.5;
}

/** Cluster centres sorted by cluster size, largest first. */
function kMeans(samples: Rgb[], k: number, iterations = 8): Rgb[] {
  const step = Math.max(1, Math.floor(samples.length / k));
  let centres: Rgb[] = Array.from({ length: k }, (_, i) => [...samples[Math.min(i * step, samples.length - 1)]] as Rgb);
  let counts = new Array(k).fill(0);
  for (let it = 0; it < iterations; it++) {
    const sums = centres.map(() => [0, 0, 0]);
    counts = new Array(k).fill(0);
    for (const s of samples) {
      let best = 0;
      let bestD = Infinity;
      centres.forEach((c, j) => {
        const d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2;
        if (d < bestD) [best, bestD] = [j, d];
      });
      counts[best]++;
      for (let ch = 0; ch < 3; ch++) sums[best][ch] += s[ch];
    }
    centres = centres.map((c, j) => (counts[j] ? (sums[j].map((v) => v / counts[j]) as Rgb) : c));
  }
  return centres.map((c, j) => ({ c, n: counts[j] })).sort((a, b) => b.n - a.n).map(({ c }) => c);
}
