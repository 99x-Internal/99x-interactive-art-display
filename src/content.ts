// Editable content (public/content.json): the mark, the values words, captions and theme packs. No code changes needed.

import { hexToRgb } from './mood';
import type { Rgb } from './vision';

export interface Captions {
  /** Shown while someone is far away. */
  notice: string;
  /** Hints shown while someone is close, each until they've done that gesture. Toggled in the tuning panel. */
  waveHint: string;
  bloomHint: string;
  /** Shown as a visitor leaves. `{n}` is today's count. */
  exit: string;
  /** Shown under today's count in attract mode. */
  count: string;
  countOne: string;
}

export interface Theme {
  id: string;
  name: string;
  /** Active from..to (inclusive, "MM-DD"); may wrap over new year. */
  from: string;
  to: string;
  /** Text the threads gather into in attract mode, and the caption under it. */
  greeting: string;
  caption: string;
  background: Rgb;
  palette: [Rgb, Rgb, Rgb];
  /** Replaces the values words while the theme is on, if given. */
  values?: string[];
}

export interface Content {
  mark: string;
  values: string[];
  captions: Captions;
  themes: Theme[];
}

export const FALLBACK_CONTENT: Content = {
  mark: '99x',
  values: ['Support', 'Own', 'Learn', 'Initiate', 'Discern'],
  captions: {
    notice: 'Step closer',
    waveHint: 'Wave hello',
    bloomHint: 'Raise both hands',
    exit: 'Woven in · {n} today',
    count: 'people woven in today',
    countOne: 'person woven in today',
  },
  themes: [],
};

export async function loadContent(): Promise<Content> {
  const fallback = FALLBACK_CONTENT;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}content.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const json = await res.json();
    const values = words(json.values);
    const c = json.captions ?? {};
    return {
      mark: text(json.mark) ?? fallback.mark,
      values: values.length ? values : fallback.values,
      captions: {
        notice: text(c.notice) ?? fallback.captions.notice,
        waveHint: text(c.waveHint) ?? fallback.captions.waveHint,
        bloomHint: text(c.bloomHint) ?? fallback.captions.bloomHint,
        exit: text(c.exit) ?? fallback.captions.exit,
        count: text(c.count) ?? fallback.captions.count,
        countOne: text(c.countOne) ?? fallback.captions.countOne,
      },
      themes: Array.isArray(json.themes) ? json.themes.flatMap(parseTheme) : [],
    };
  } catch (err) {
    console.warn('content.json unavailable, using defaults', err);
    return fallback;
  }
}

/** The theme to show: `setting` is 'auto' (by date), 'none', or a theme id. */
export function activeTheme(content: Content, setting: string, date = new Date()): Theme | null {
  if (setting === 'none') return null;
  if (setting !== 'auto') return content.themes.find((t) => t.id === setting) ?? null;
  const md = monthDay(date);
  return content.themes.find((t) => (t.from <= t.to ? md >= t.from && md <= t.to : md >= t.from || md <= t.to)) ?? null;
}

function monthDay(date: Date) {
  return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function parseTheme(t: Record<string, unknown>): Theme[] {
  const hex = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  const md = (v: unknown) => typeof v === 'string' && /^\d\d-\d\d$/.test(v);
  const palette = t.palette;
  if (!text(t.id) || !md(t.from) || !md(t.to) || !Array.isArray(palette) || palette.length < 3 || !palette.every(hex)) {
    console.warn('Skipping invalid theme in content.json', t);
    return [];
  }
  const values = words(t.values);
  return [
    {
      id: t.id as string,
      name: text(t.name) ?? (t.id as string),
      from: t.from as string,
      to: t.to as string,
      greeting: text(t.greeting) ?? '',
      caption: text(t.caption) ?? '',
      background: hexToRgb(hex(t.background) ? (t.background as string) : '#020309'),
      palette: palette.slice(0, 3).map((p) => hexToRgb(p as string)) as [Rgb, Rgb, Rgb],
      values: values.length ? values : undefined,
    },
  ];
}

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v : undefined;
}

function words(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((w): w is string => typeof w === 'string' && w.trim() !== '') : [];
}
