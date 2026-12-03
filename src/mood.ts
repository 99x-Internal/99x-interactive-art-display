// Time-of-day mood: background and the default thread palette drift through the day.

import type { Rgb } from './vision';

export interface Mood {
  background: Rgb;
  palette: [Rgb, Rgb, Rgb];
}

const KEYFRAMES: { hour: number; background: string; palette: [string, string, string] }[] = [
  { hour: 6, background: '#0b0612', palette: ['#ffb347', '#ff6f91', '#9b5de5'] }, // dawn
  { hour: 10, background: '#04050d', palette: ['#2de2e6', '#3a6bff', '#b44dff'] }, // day
  { hour: 17, background: '#0b0514', palette: ['#ff7e5f', '#c86dd7', '#3a6bff'] }, // dusk
  { hour: 21, background: '#020309', palette: ['#3a6bff', '#6a4dff', '#2de2e6'] }, // night
];

/** `hour` is 0..24 (fractional). Interpolates between the neighbouring keyframes, wrapping at midnight. */
export function moodAt(hour: number): Mood {
  const n = KEYFRAMES.length;
  let i = KEYFRAMES.findIndex((k) => k.hour > hour) - 1;
  if (i < 0) i = n - 1; // before the first keyframe: between the last one and the first
  const a = KEYFRAMES[i];
  const b = KEYFRAMES[(i + 1) % n];
  const span = (b.hour - a.hour + 24) % 24 || 24;
  const t = ((hour - a.hour + 24) % 24) / span;
  const mix = (x: string, y: string) => lerpRgb(hexToRgb(x), hexToRgb(y), smooth(t));
  return {
    background: mix(a.background, b.background),
    palette: [mix(a.palette[0], b.palette[0]), mix(a.palette[1], b.palette[1]), mix(a.palette[2], b.palette[2])],
  };
}

export function currentHour(date = new Date()) {
  return date.getHours() + date.getMinutes() / 60;
}

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

/**
 * Turn sampled clothing colours into glowing thread colours: keep each hue, but lift saturation and lightness.
 * Near-grey clothing (black, white, grey) has no reliable hue, so it borrows hues from the mood palette.
 */
export function vividPalette(clothing: Rgb[], fallback: [Rgb, Rgb, Rgb]): [Rgb, Rgb, Rgb] {
  const hues = clothing.map(rgbToHsl).filter(([, s, l]) => s > 0.18 && l > 0.08 && l < 0.92).map(([h]) => h);
  if (!hues.length) return fallback;
  // Fill missing slots with analogous hues so the palette always has some variety.
  const out = [hues[0], hues[1] ?? hues[0] + 0.08, hues[2] ?? hues[0] - 0.08];
  return out.map((h, i) => hslToRgb(((h % 1) + 1) % 1, 0.85, 0.6 - i * 0.05)) as [Rgb, Rgb, Rgb];
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)];
}
