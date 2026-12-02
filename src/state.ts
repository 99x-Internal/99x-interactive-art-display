// Interaction state machine: attract → notice → mirror → play → portrait → exit.

import { config } from './config';
import type { Features } from './vision';

export type State = 'attract' | 'notice' | 'mirror' | 'play' | 'portrait' | 'exit';

const ENGAGED: ReadonlySet<State> = new Set(['notice', 'mirror', 'play', 'portrait']);
const CLOSE: ReadonlySet<State> = new Set(['mirror', 'play', 'portrait']);
/** Once close, a person must step back past this fraction of the threshold to drop back to notice. */
const CLOSE_HYSTERESIS = 0.85;

export class StateMachine {
  state: State = 'attract';
  enteredAt = 0;
  /** People who engaged and then left. Becomes the tapestry counter in phase 4. */
  visitors = 0;

  private firstSeenAt: number | null = null;
  private lastSeenAt = -Infinity;
  private stillSince: number | null = null;

  update(f: Features, now: number): State {
    if (f.peopleCount > 0) {
      this.lastSeenAt = now;
      this.firstSeenAt ??= now;
    } else if (now - this.lastSeenAt >= config.presenceExitMs) {
      this.firstSeenAt = null;
    }

    const present = this.firstSeenAt !== null && now - this.firstSeenAt >= config.presenceEnterMs;

    if (!present) {
      this.stillSince = null;
      if (ENGAGED.has(this.state)) {
        this.visitors++;
        this.go('exit', now);
      } else if (this.state === 'exit' && now - this.enteredAt >= config.exitDurationMs) {
        this.go('attract', now);
      }
      return this.state;
    }

    // While briefly out of frame, hold the current state rather than reacting to missing features.
    if (f.peopleCount === 0) return this.state;

    if (f.motionEnergy < config.stillMotion) this.stillSince ??= now;
    else this.stillSince = null;

    const threshold = CLOSE.has(this.state)
      ? config.closeShoulderWidth * CLOSE_HYSTERESIS
      : config.closeShoulderWidth;
    const close = f.shoulderWidth >= threshold;

    if (!close) this.go('notice', now);
    else if (f.handsRaised) this.go('play', now);
    else if (this.stillSince !== null && now - this.stillSince >= config.portraitStillMs) this.go('portrait', now);
    else this.go('mirror', now);

    return this.state;
  }

  private go(next: State, now: number) {
    if (next === this.state) return;
    this.state = next;
    this.enteredAt = now;
  }
}
