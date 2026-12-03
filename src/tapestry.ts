// The tapestry: every visitor who leaves adds a strand, and the strands weave into a band along the bottom of the
// screen through the day. Only abstract strand data is kept (colours, movement, time spent), on this device, for today.

import type { Rgb } from './vision';

export interface Strand {
  /** When the visitor left (epoch ms). */
  t: number;
  /** Their thread colours, as hex. */
  colors: [string, string, string];
  /** 0 = calm, 1 = energetic. Calm strands are long gentle waves, energetic ones tighter and wilder. */
  energy: number;
  /** Seconds they stayed. Longer visits give a bolder strand. */
  dwell: number;
}

const STORAGE_KEY = 'weave-tapestry';
const MAX_STRANDS = 600;
/** How long a new strand takes to weave in, ms. */
const WEAVE_IN_MS = 3000;
/** Path resolution: points per strand. */
const SEGMENTS = 72;

interface Layout {
  y: number;
  gradient: CanvasGradient | null;
  gradientWidth: number;
}

export class Tapestry {
  strands: Strand[] = [];
  private day = today();
  private ctx: CanvasRenderingContext2D;
  private layout: Layout[] = [];
  private newest: { at: number; originX: number } | null = null;
  private emphasis = 1;
  private time = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.load();
  }

  get count() {
    this.rollover();
    return this.strands.length;
  }

  /** Add a visitor's strand. `originX` (0..1 across the screen) is where they stood; the strand weaves out from there. */
  add(colors: [Rgb, Rgb, Rgb], energy: number, dwell: number, originX = 0.5) {
    this.rollover();
    this.strands.push({ t: Date.now(), colors: colors.map(toHex) as Strand['colors'], energy, dwell });
    const excess = this.strands.length - MAX_STRANDS;
    if (excess > 0) {
      this.strands.splice(0, excess);
      this.layout.splice(0, excess);
    }
    this.newest = { at: performance.now(), originX };
    this.save();
  }

  clear() {
    this.strands = [];
    this.layout = [];
    this.newest = null;
    this.save();
  }

  /** `emphasis` 0..1: full in attract mode, dimmed while someone is in front of the screen. */
  draw(dtSeconds: number, emphasis: number, visible: boolean) {
    const { canvas, ctx } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      this.layout.forEach((l) => (l.gradient = null));
    }
    ctx.clearRect(0, 0, w, h);
    this.rollover();

    this.time += dtSeconds;
    this.emphasis += ((visible ? emphasis : 0) - this.emphasis) * (1 - Math.exp(-1.5 * dtSeconds));
    const n = this.strands.length;
    if (!n || this.emphasis < 0.01) return;

    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    // Many strands would add up to white, so each gets fainter as the tapestry fills.
    const density = Math.min(1, Math.sqrt(40 / n));
    const now = performance.now();

    while (this.layout.length < n) this.layout.push({ y: h * 0.5, gradient: null, gradientWidth: 0 });
    this.layout.length = n;

    for (let i = 0; i < n; i++) {
      const s = this.strands[i];
      const l = this.layout[i];
      // Strands spread evenly down the band (oldest on top) and glide to their new row as more arrive.
      const targetY = h * (0.18 + 0.68 * ((i + 0.5) / n));
      l.y += (targetY - l.y) * (1 - Math.exp(-2 * dtSeconds));
      if (!l.gradient || l.gradientWidth !== w) {
        l.gradient = ctx.createLinearGradient(0, 0, w, 0);
        s.colors.forEach((c, k) => l.gradient!.addColorStop(k / 2, c));
        l.gradientWidth = w;
      }

      let reveal = 1;
      let originX = 0.5;
      let flash = 0;
      if (i === n - 1 && this.newest) {
        const p = Math.min(1, (now - this.newest.at) / WEAVE_IN_MS);
        reveal = 1 - Math.pow(1 - p, 3);
        originX = this.newest.originX;
        flash = 1 - p;
        if (p >= 1) this.newest = null;
      }

      const seed = hash(s.t);
      const freq = 1.2 + 2.8 * s.energy; // waves across the width
      const amp = h * (0.07 + 0.16 * s.energy);
      // Neighbours sway in opposite directions so they keep crossing: the X of 99x.
      const dir = i % 2 ? 1 : -1;
      const phase = seed * Math.PI * 2 + dir * this.time * (0.15 + 0.25 * s.energy);
      const x0 = (originX - reveal) * w;
      const x1 = (originX + reveal) * w;

      ctx.beginPath();
      let started = false;
      for (let k = 0; k <= SEGMENTS; k++) {
        const x = (k / SEGMENTS) * w;
        if (x < x0 || x > x1) continue;
        const u = x / w;
        const y = l.y + amp * Math.sin(Math.PI * 2 * freq * u + phase) + amp * 0.3 * Math.sin(Math.PI * 2 * (freq * 2.3) * u - phase * 1.7);
        if (started) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        started = true;
      }
      if (!started) continue;

      const bold = 0.8 + Math.min(1, s.dwell / 30) * 0.8;
      const alpha = this.emphasis * density;
      ctx.strokeStyle = l.gradient;
      ctx.globalAlpha = Math.min(1, alpha * 0.12 + flash * 0.3);
      ctx.lineWidth = (5 + flash * 10) * bold * dpr;
      ctx.stroke();
      ctx.globalAlpha = Math.min(1, alpha * 0.75 + flash);
      ctx.lineWidth = 1.1 * bold * dpr;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** A new day starts a new tapestry. */
  private rollover() {
    const d = today();
    if (d === this.day) return;
    this.day = d;
    this.clear();
  }

  private load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (saved?.day === this.day && Array.isArray(saved.strands)) this.strands = saved.strands.filter(isStrand);
    } catch {
      // Storage unavailable or corrupt: start empty.
    }
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ day: this.day, strands: this.strands }));
    } catch {
      // Storage unavailable: the tapestry lasts until reload.
    }
  }
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function toHex(rgb: Rgb) {
  return '#' + rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
}

function hash(n: number) {
  const x = Math.sin(n * 0.0001 + 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function isStrand(s: unknown): s is Strand {
  const v = s as Strand;
  return typeof v?.t === 'number' && Array.isArray(v.colors) && v.colors.length === 3 && typeof v.energy === 'number' && typeof v.dwell === 'number';
}
