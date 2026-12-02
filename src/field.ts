// Target fields the threads are drawn into: the visitor's silhouette, or the 99x mark in attract mode.
// Packed into one texture: R = sharp mask, G = distance to the mask (pull toward the nearest point of it),
// B = narrow blur (its gradient is the inward normal at the edge).

import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, Vector4 } from 'three';

/** Edge blur radius as a fraction of field width. */
const EDGE_RADIUS = 0.015;
const EDGE_PASSES = 2;

export class Field {
  readonly texture: DataTexture;
  /** Maps screen UV (y up) to field UV: fieldUv = screenUv * xy + zw. */
  readonly xform = new Vector4(1, -1, 0, 1);

  private sharp: Float32Array;
  private distance: Float32Array;
  private edge: Float32Array;
  private tmp: Float32Array;
  private packed: Uint16Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    const n = width * height;
    this.sharp = new Float32Array(n);
    this.distance = new Float32Array(n);
    this.edge = new Float32Array(n);
    this.tmp = new Float32Array(n);
    this.packed = new Uint16Array(n * 4);
    this.texture = new DataTexture(this.packed, width, height, RGBAFormat, HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  /** `src` is a row-major mask (row 0 = top of the image), values 0..1, any resolution. */
  setMask(src: ArrayLike<number>, srcWidth: number, srcHeight: number) {
    resample(src, srcWidth, srcHeight, this.sharp, this.width, this.height);

    const { width: w, height: h } = this;
    distanceTransform(this.sharp, this.distance, w, h);
    blur(this.sharp, this.edge, this.tmp, w, h, Math.max(1, Math.round(w * EDGE_RADIUS)), EDGE_PASSES);

    const toHalf = DataUtils.toHalfFloat;
    for (let i = 0; i < this.sharp.length; i++) {
      this.packed[i * 4] = toHalf(this.sharp[i]);
      this.packed[i * 4 + 1] = toHalf(this.distance[i]);
      this.packed[i * 4 + 2] = toHalf(this.edge[i]);
      this.packed[i * 4 + 3] = toHalf(1);
    }
    this.texture.needsUpdate = true;
  }

  /** Map the field onto the video's cover-fit rect on screen, optionally mirrored. */
  fitVideo(videoWidth: number, videoHeight: number, screenWidth: number, screenHeight: number, mirror: boolean) {
    const scale = Math.max(screenWidth / videoWidth, screenHeight / videoHeight);
    const w = (videoWidth * scale) / screenWidth;
    const h = (videoHeight * scale) / screenHeight;
    const x0 = (1 - w) / 2;
    const y0 = (1 - h) / 2;
    if (mirror) this.xform.set(-1 / w, -1 / h, 1 + x0 / w, 1 + y0 / h);
    else this.xform.set(1 / w, -1 / h, -x0 / w, 1 + y0 / h);
  }

  dispose() {
    this.texture.dispose();
  }
}

/** A field covering the whole screen with the 99x mark centred in it. */
export function createMarkField(aspect: number, text = '99x'): Field {
  const width = 192;
  const height = Math.max(8, Math.round(width / aspect));
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const font = (size: number) => `900 ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.font = font(100);
  const size = Math.min(height * 0.6, (100 * width * 0.6) / ctx.measureText(text).width);
  ctx.font = font(size);
  ctx.fillText(text, width / 2, height / 2);

  const px = ctx.getImageData(0, 0, width, height).data;
  const mask = new Float32Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4] / 255;

  const field = new Field(width, height);
  field.setMask(mask, width, height);
  return field;
}

/** Area-average (or nearest, when upscaling) resample into `dst`. */
function resample(src: ArrayLike<number>, sw: number, sh: number, dst: Float32Array, dw: number, dh: number) {
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor((y * sh) / dh);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / dh));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor((x * sw) / dw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / dw));
      let sum = 0;
      for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) sum += src[sy * sw + sx];
      dst[y * dw + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
}

/**
 * Two-pass chamfer distance from each pixel to the nearest mask pixel (mask >= 0.5),
 * in field widths, capped at 1. An empty mask gives 1 everywhere, so there's no pull.
 */
function distanceTransform(mask: Float32Array, out: Float32Array, w: number, h: number) {
  const INF = 1e9;
  const D = Math.SQRT2;
  for (let i = 0; i < mask.length; i++) out[i] = mask[i] >= 0.5 ? 0 : INF;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let d = out[i];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, out[i - 1] + 1);
      if (y > 0) {
        d = Math.min(d, out[i - w] + 1);
        if (x > 0) d = Math.min(d, out[i - w - 1] + D);
        if (x < w - 1) d = Math.min(d, out[i - w + 1] + D);
      }
      out[i] = d;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let d = out[i];
      if (d === 0) continue;
      if (x < w - 1) d = Math.min(d, out[i + 1] + 1);
      if (y < h - 1) {
        d = Math.min(d, out[i + w] + 1);
        if (x < w - 1) d = Math.min(d, out[i + w + 1] + D);
        if (x > 0) d = Math.min(d, out[i + w - 1] + D);
      }
      out[i] = d;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] / w);
}

/** Repeated separable box blur (approximates a Gaussian). Outside the field counts as 0. */
function blur(src: Float32Array, out: Float32Array, tmp: Float32Array, w: number, h: number, r: number, passes: number) {
  for (let pass = 0; pass < passes; pass++) {
    boxH(pass === 0 ? src : out, tmp, w, h, r);
    boxV(tmp, out, w, h, r);
  }
}

function boxH(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
  const norm = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++) acc += src[row + x];
    for (let x = 0; x < w; x++) {
      dst[row + x] = acc * norm;
      if (x + r + 1 < w) acc += src[row + x + r + 1];
      if (x - r >= 0) acc -= src[row + x - r];
    }
  }
}

function boxV(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
  const norm = 1 / (2 * r + 1);
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = 0; y <= Math.min(r, h - 1); y++) acc += src[y * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc * norm;
      if (y + r + 1 < h) acc += src[(y + r + 1) * w + x];
      if (y - r >= 0) acc -= src[(y - r) * w + x];
    }
  }
}
