// Debug overlay: camera image, silhouette mask and pose landmarks drawn on a transparent 2D canvas above the threads.

import { PoseLandmarker } from '@mediapipe/tasks-vision';
import { config } from './config';
import type { State } from './state';
import type { Features, Hand, Mask } from './vision';

const STATE_COLORS: Record<State, string> = {
  attract: '#8a8aff',
  notice: '#5ad1ff',
  mirror: '#4dffa6',
  play: '#ffd54d',
  portrait: '#ff7ad9',
  exit: '#ff8a5a',
};

const POSE_COLORS = ['#4dffa6', '#ffd54d', '#ff7ad9', '#5ad1ff'];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class DebugView {
  private ctx: CanvasRenderingContext2D;
  private maskCtx = new OffscreenCanvas(1, 1).getContext('2d')!;
  private maskImage: ImageData | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  draw(video: HTMLVideoElement, features: Features, state: State) {
    const { canvas, ctx } = this;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(canvas.clientWidth * dpr);
    const ch = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    ctx.clearRect(0, 0, cw, ch);
    if (!video.videoWidth) return;

    const rect = coverRect(video.videoWidth, video.videoHeight, cw, ch);

    ctx.save();
    if (config.mirror) {
      ctx.translate(cw, 0);
      ctx.scale(-1, 1);
    }

    if (config.showVideo) {
      ctx.globalAlpha = 0.6;
      ctx.drawImage(video, rect.x, rect.y, rect.w, rect.h);
      ctx.globalAlpha = 1;
    }

    if (config.showMask && features.mask) {
      this.drawMask(features.mask, rect, STATE_COLORS[state]);
    }

    if (config.showLandmarks) {
      features.poses.forEach((pose, i) => this.drawPose(pose, rect, POSE_COLORS[i % POSE_COLORS.length], dpr));
      for (const hand of features.hands) this.drawHand(hand, rect, dpr);
    }

    ctx.restore();

    // State border so the current state is readable from across the room.
    ctx.strokeStyle = STATE_COLORS[state];
    ctx.lineWidth = 6 * dpr;
    ctx.strokeRect(0, 0, cw, ch);
  }

  private drawMask(mask: Mask, rect: Rect, color: string) {
    const { width, height, data } = mask;
    if (!this.maskImage || this.maskImage.width !== width || this.maskImage.height !== height) {
      this.maskCtx.canvas.width = width;
      this.maskCtx.canvas.height = height;
      this.maskImage = new ImageData(width, height);
    }
    const [r, g, b] = hexToRgb(color);
    const px = this.maskImage.data;
    for (let i = 0; i < data.length; i++) {
      px[i * 4] = r;
      px[i * 4 + 1] = g;
      px[i * 4 + 2] = b;
      px[i * 4 + 3] = data[i] * 150;
    }
    this.maskCtx.putImageData(this.maskImage, 0, 0);
    this.ctx.drawImage(this.maskCtx.canvas, rect.x, rect.y, rect.w, rect.h);
  }

  private drawPose(pose: { x: number; y: number; visibility?: number }[], rect: Rect, color: string, dpr: number) {
    const { ctx } = this;
    const px = (i: number) => rect.x + pose[i].x * rect.w;
    const py = (i: number) => rect.y + pose[i].y * rect.h;
    const visible = (i: number) => (pose[i].visibility ?? 1) > 0.5;

    ctx.strokeStyle = color;
    ctx.lineWidth = 3 * dpr;
    ctx.beginPath();
    for (const { start, end } of PoseLandmarker.POSE_CONNECTIONS) {
      if (!visible(start) || !visible(end)) continue;
      ctx.moveTo(px(start), py(start));
      ctx.lineTo(px(end), py(end));
    }
    ctx.stroke();

    ctx.fillStyle = '#fff';
    for (let i = 0; i < pose.length; i++) {
      if (!visible(i)) continue;
      ctx.beginPath();
      ctx.arc(px(i), py(i), 3.5 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawHand(hand: Hand, rect: Rect, dpr: number) {
    const { ctx } = this;
    ctx.fillStyle = '#ffd54d';
    for (const l of hand.landmarks) {
      ctx.beginPath();
      ctx.arc(rect.x + l.x * rect.w, rect.y + l.y * rect.h, 2.5 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#ffd54d';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.arc(rect.x + hand.x * rect.w, rect.y + hand.y * rect.h, 14 * dpr, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Rect that scales the video to fill the canvas, cropping the overflow (CSS object-fit: cover). */
function coverRect(vw: number, vh: number, cw: number, ch: number): Rect {
  const scale = Math.max(cw / vw, ch / vh);
  const w = vw * scale;
  const h = vh * scale;
  return { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function stateColor(state: State) {
  return STATE_COLORS[state];
}
