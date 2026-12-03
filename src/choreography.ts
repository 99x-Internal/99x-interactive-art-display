// Maps the interaction state to what the threads do: which shape they're drawn into, how strongly, and how they move.

import { config } from './config';
import type { State } from './state';

/** A target shape: the visitor's silhouette, the 99x mark, or some text (a values word, today's count, a greeting). */
export type FieldKey = 'person' | 'mark' | `text:${string}`;

export interface Scene {
  /** The threads morph from one shape to the next: fieldAt = mix(from, to, mix). */
  from: FieldKey;
  to: FieldKey;
  mix: number;
  /** 0 = free drift, 1 = fully drawn into the shape. */
  attract: number;
  /** Multiplier on flow speed. */
  flow: number;
  /** 0..1: how much energetic movement makes the threads sparkle. */
  sparkle: number;
  /** Downward drift (world units/s): as a visitor leaves, their threads flow down into the tapestry. */
  drift: number;
}

interface Target {
  attract: number;
  flow: number;
  drift?: number;
}

const TARGETS: Record<Exclude<State, 'attract'>, Target> = {
  notice: { attract: 0.25, flow: 1 }, // lean toward the visitor
  mirror: { attract: 1, flow: 1 },
  play: { attract: 1, flow: 1.6 },
  portrait: { attract: 1, flow: 0.35 }, // settle
  exit: { attract: 0, flow: 1.4, drift: 0.12 }, // release the figure down into the tapestry
};

const CLOSE: ReadonlySet<State> = new Set(['mirror', 'play', 'portrait']);

/** How quickly attract/flow approach their targets, per second. */
const EASE_RATE = 2;
/** How quickly one shape morphs into the next, per second. */
const MORPH_RATE = 1.5;
/** Motion energy at which a visitor counts as fully energetic. */
export const ENERGY_FULL = 0.04;

export class Choreography {
  readonly scene: Scene = { from: 'mark', to: 'mark', mix: 1, attract: 0, flow: 1, sparkle: 0, drift: 0 };
  /** What attract mode gathers into, one per cycle in turn: the mark, today's count, a theme greeting. */
  vignettes: FieldKey[] = ['mark'];
  /** The vignette being gathered right now, if any. */
  gathering: FieldKey | null = null;
  /** Counts gathers, so the vignettes keep taking turns across attract sessions. */
  private gatherCount = -1;
  private gatherPeriod = -1;
  private bloomWord = '';
  private bloomUntil = -Infinity;
  private energy = 0;

  /** Morph the visitor's figure into `word` for a few seconds. */
  bloom(word: string, now: number) {
    this.bloomWord = word;
    this.bloomUntil = now + config.bloomSec * 1000;
  }

  get blooming() {
    return this.bloomUntil > performance.now() ? this.bloomWord : null;
  }

  update(state: State, stateEnteredAt: number, now: number, dtSeconds: number, motionEnergy: number): Scene {
    const close = CLOSE.has(state);
    if (!close) this.bloomUntil = -Infinity;

    let shape: FieldKey | null = null;
    let target: Target;
    if (state !== 'attract') this.gatherPeriod = -1;
    this.gathering = state === 'attract' ? this.vignetteAt(now - stateEnteredAt) : null;
    if (state === 'attract') {
      shape = this.gathering;
      target = this.gathering ? { attract: 1, flow: 0.6 } : { attract: 0, flow: 1 };
    } else if (now < this.bloomUntil) {
      shape = `text:${this.bloomWord}`;
      target = { attract: 1, flow: 0.6 };
    } else {
      shape = 'person';
      target = TARGETS[state];
    }
    this.morphTo(shape);

    const k = 1 - Math.exp(-EASE_RATE * dtSeconds);
    const s = this.scene;
    const energyTarget = close ? Math.min(1, motionEnergy / ENERGY_FULL) : 0;
    this.energy += (energyTarget - this.energy) * k;

    s.mix += (1 - s.mix) * (1 - Math.exp(-MORPH_RATE * dtSeconds));
    s.attract += (target.attract - s.attract) * k;
    s.flow += (target.flow * (1 + 0.8 * this.energy) - s.flow) * k;
    s.sparkle = this.energy;
    s.drift += ((target.drift ?? 0) - s.drift) * k;
    return s;
  }

  private morphTo(shape: FieldKey | null) {
    const s = this.scene;
    if (shape === null || shape === s.to) return;
    // If the current morph is mostly done, start the next one from where it was heading.
    // Otherwise keep the blend and just retarget it, so the threads never snap.
    if (s.mix >= 0.5) {
      s.from = s.to;
      s.mix = 0;
    }
    s.to = shape;
  }

  /** In attract mode the threads drift, then gather into the next vignette at the end of each cycle. */
  private vignetteAt(msInAttract: number): FieldKey | null {
    const period = config.gatherEverySec * 1000;
    const duration = Math.min(config.gatherForSec * 1000, period);
    if (msInAttract % period < period - duration || !this.vignettes.length) return null;
    const index = Math.floor(msInAttract / period);
    if (index !== this.gatherPeriod) {
      this.gatherPeriod = index;
      this.gatherCount++;
    }
    return this.vignettes[this.gatherCount % this.vignettes.length];
  }
}
