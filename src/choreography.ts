// Maps the interaction state to what the threads do: which shape they're drawn into, how strongly, and how they move.

import { config } from './config';
import type { State } from './state';

/** A target shape: the visitor's silhouette, the 99x mark, or a values word. */
export type FieldKey = 'person' | 'mark' | `word:${string}`;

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
}

const TARGETS: Record<Exclude<State, 'attract'>, { attract: number; flow: number }> = {
  notice: { attract: 0.25, flow: 1 }, // lean toward the visitor
  mirror: { attract: 1, flow: 1 },
  play: { attract: 1, flow: 1.6 },
  portrait: { attract: 1, flow: 0.35 }, // settle
  exit: { attract: 0, flow: 1.4 }, // release the figure
};

const CLOSE: ReadonlySet<State> = new Set(['mirror', 'play', 'portrait']);

/** How quickly attract/flow approach their targets, per second. */
const EASE_RATE = 2;
/** How quickly one shape morphs into the next, per second. */
const MORPH_RATE = 1.5;
/** Motion energy at which a visitor counts as fully energetic. */
const ENERGY_FULL = 0.04;

export class Choreography {
  readonly scene: Scene = { from: 'mark', to: 'mark', mix: 1, attract: 0, flow: 1, sparkle: 0 };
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
    let target: { attract: number; flow: number };
    if (state === 'attract') {
      const gathering = this.isGathering(now - stateEnteredAt);
      if (gathering) shape = 'mark';
      target = gathering ? { attract: 1, flow: 0.6 } : { attract: 0, flow: 1 };
    } else if (now < this.bloomUntil) {
      shape = `word:${this.bloomWord}`;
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

  /** In attract mode the threads periodically gather into the 99x mark, at the end of each cycle. */
  private isGathering(msInAttract: number) {
    const period = config.gatherEverySec * 1000;
    const duration = Math.min(config.gatherForSec * 1000, period);
    return msInAttract % period >= period - duration;
  }
}
