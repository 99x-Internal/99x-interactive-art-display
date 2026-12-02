// On-device vision: selfie segmentation + pose + frame-difference motion energy.
// Frames never leave the browser; only the derived features below are kept.

import {
  FilesetResolver,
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

export interface Features {
  timestamp: number;
  mask: Mask | null;
  poses: NormalizedLandmark[][];
  peopleCount: number;
  /** Largest shoulder width as a fraction of frame height: a proxy for how close the nearest person is. */
  shoulderWidth: number;
  /** Smoothed mean luminance change inside the silhouette, 0..1. */
  motionEnergy: number;
  /** Any person has a wrist above their nose. Stand-in for the hand model, which comes in phase 3. */
  handsRaised: boolean;
}

export const emptyFeatures = (): Features => ({
  timestamp: 0,
  mask: null,
  poses: [],
  peopleCount: 0,
  shoulderWidth: 0,
  motionEnergy: 0,
  handsRaised: false,
});

// Pose landmark indices (BlazePose topology).
const NOSE = 0;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;

const BASE = import.meta.env.BASE_URL;
const MAX_POSES = 4;
const MOTION_SMOOTHING = 0.3;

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
  private motion = new MotionEnergy(64, 36);
  private smoothedMotion = 0;

  private constructor(
    private segmenter: ImageSegmenter,
    private pose: PoseLandmarker,
  ) {}

  static async create() {
    const fileset = await FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`);
    const [segmenter, pose] = await Promise.all([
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
    ]);
    return new Vision(segmenter, pose);
  }

  /** `timestamp` must increase on every call (MediaPipe VIDEO mode requirement). */
  process(video: HTMLVideoElement, timestamp: number): Features {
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

    const rawMotion = this.motion.measure(video, this.mask);
    this.smoothedMotion += (rawMotion - this.smoothedMotion) * MOTION_SMOOTHING;

    return {
      timestamp,
      mask: this.mask,
      poses,
      peopleCount: poses.length,
      shoulderWidth: Math.max(0, ...poses.map((p) => shoulderWidth(p, aspect))),
      motionEnergy: this.smoothedMotion,
      handsRaised: poses.some(handRaised),
    };
  }
}

function shoulderWidth(pose: NormalizedLandmark[], aspect: number) {
  const l = pose[LEFT_SHOULDER];
  const r = pose[RIGHT_SHOULDER];
  return Math.hypot((l.x - r.x) * aspect, l.y - r.y);
}

function handRaised(pose: NormalizedLandmark[]) {
  const nose = pose[NOSE];
  return [pose[LEFT_WRIST], pose[RIGHT_WRIST]].some((w) => (w.visibility ?? 1) > 0.5 && w.y < nose.y);
}

/** Mean absolute luminance change between frames, counted only inside the silhouette when a mask is available. */
class MotionEnergy {
  private ctx: OffscreenCanvasRenderingContext2D;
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

  measure(video: HTMLVideoElement, mask: Mask | null) {
    const { width: w, height: h } = this;
    this.ctx.drawImage(video, 0, 0, w, h);
    const px = this.ctx.getImageData(0, 0, w, h).data;

    let sum = 0;
    let count = 0;
    for (let y = 0; y < h; y++) {
      const my = mask ? Math.floor((y / h) * mask.height) * mask.width : 0;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const lum = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
        this.curr[i] = lum;
        if (!this.hasPrev) continue;
        if (mask && mask.data[my + Math.floor((x / w) * mask.width)] < 0.5) continue;
        sum += Math.abs(lum - this.prev[i]);
        count++;
      }
    }

    [this.prev, this.curr] = [this.curr, this.prev];
    this.hasPrev = true;
    return count ? sum / count : 0;
  }
}
