// Maps the interaction state to what the threads do: which field they're drawn into, how strongly, and how fast they flow.

import { config } from './config';
import type { State } from './state';

export type FieldSource = 'person' | 'mark';

export interface Scene {
  field: FieldSource;
  attract: number;
  flow: number;
}

const TARGETS: Record<Exclude<State, 'attract'>, { attract: number; flow: number }> = {
  notice: { attract: 0.25, flow: 1 }, // lean toward the visitor
  mirror: { attract: 1, flow: 1 },
  play: { attract: 1, flow: 1.6 },
  portrait: { attract: 1, flow: 0.35 }, // settle
  exit: { attract: 0, flow: 1.4 }, // release the figure
};

/** How quickly attract/flow approach their targets, per second. */
const EASE_RATE = 2;

export class Choreography {
  private scene: Scene = { field: 'mark', attract: 0, flow: 1 };

  update(state: State, stateEnteredAt: number, now: number, dtSeconds: number): Scene {
    let target: { attract: number; flow: number };
    if (state === 'attract') {
      const gathering = this.isGathering(now - stateEnteredAt);
      // Switch fields only once the threads have been released, so they never snap between targets.
      if (gathering && this.scene.attract < 0.05) this.scene.field = 'mark';
      target = gathering && this.scene.field === 'mark' ? { attract: 1, flow: 0.6 } : { attract: 0, flow: 1 };
    } else {
      if (this.scene.field !== 'person' && this.scene.attract < 0.05) this.scene.field = 'person';
      target = this.scene.field === 'person' ? TARGETS[state] : { attract: 0, flow: 1 };
    }

    const k = 1 - Math.exp(-EASE_RATE * dtSeconds);
    this.scene.attract += (target.attract - this.scene.attract) * k;
    this.scene.flow += (target.flow - this.scene.flow) * k;
    return this.scene;
  }

  /** In attract mode the threads periodically gather into the 99x mark, at the end of each cycle. */
  private isGathering(msInAttract: number) {
    const period = config.gatherEverySec * 1000;
    const duration = Math.min(config.gatherForSec * 1000, period);
    return msInAttract % period >= period - duration;
  }
}
