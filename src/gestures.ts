// Tracks hands across vision frames (for velocity) and turns them into gesture events:
// a wave (sparks from that hand) and both hands raised (a values word blooms).

import { config } from './config';
import type { Features } from './vision';

export interface TrackedHand {
  id: number;
  /** Normalized, unmirrored video coordinates (y down), and velocity in those units per second. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  lastSeen: number;
  history: { t: number; x: number }[];
  lastWaveAt: number;
}

export type GestureEvent = { type: 'wave'; hand: TrackedHand } | { type: 'bloom' };

/** Max palm movement between frames for it to count as the same hand. */
const MATCH_DISTANCE = 0.15;
/** Velocity smoothing per frame. */
const VELOCITY_SMOOTHING = 0.5;
const WAVE_WINDOW_MS = 1200;
/** Horizontal swing (fraction of frame width) a wave stroke must cover. */
const WAVE_AMPLITUDE = 0.04;
/** Direction changes within the window that count as a wave (left-right-left). */
const WAVE_REVERSALS = 2;
const WAVE_COOLDOWN_MS = 1500;
/** How long both hands must stay up before the word blooms. */
const BLOOM_HOLD_MS = 400;

export class Gestures {
  hands: TrackedHand[] = [];
  private nextId = 1;
  private raisedSince: number | null = null;
  private lastBloomAt = -Infinity;

  update(f: Features, now: number): GestureEvent[] {
    const events: GestureEvent[] = [];
    this.trackHands(f, now);

    for (const hand of this.hands) {
      hand.history.push({ t: now, x: hand.x });
      while (hand.history.length && now - hand.history[0].t > WAVE_WINDOW_MS) hand.history.shift();
      if (now - hand.lastWaveAt < WAVE_COOLDOWN_MS) continue;
      if (countReversals(hand.history.map((h) => h.x), WAVE_AMPLITUDE) >= WAVE_REVERSALS) {
        hand.lastWaveAt = now;
        hand.history = [];
        events.push({ type: 'wave', hand });
      }
    }

    if (f.bothHandsRaised) this.raisedSince ??= now;
    else this.raisedSince = null;
    const cooldown = (config.bloomSec + config.bloomCooldownSec) * 1000;
    if (this.raisedSince !== null && now - this.raisedSince >= BLOOM_HOLD_MS && now - this.lastBloomAt >= cooldown) {
      this.lastBloomAt = now;
      events.push({ type: 'bloom' });
    }

    return events;
  }

  /** Greedy nearest-neighbour matching of this frame's palms to the tracked hands. */
  private trackHands(f: Features, now: number) {
    const unmatched = [...this.hands];
    const next: TrackedHand[] = [];
    for (const palm of f.hands) {
      let best = -1;
      let bestDistance = MATCH_DISTANCE;
      unmatched.forEach((t, i) => {
        const d = Math.hypot(t.x - palm.x, t.y - palm.y);
        if (d < bestDistance) [best, bestDistance] = [i, d];
      });
      if (best < 0) {
        next.push({ id: this.nextId++, x: palm.x, y: palm.y, vx: 0, vy: 0, lastSeen: now, history: [], lastWaveAt: -Infinity });
        continue;
      }
      const t = unmatched.splice(best, 1)[0];
      const dt = Math.max(1, now - t.lastSeen) / 1000;
      t.vx += ((palm.x - t.x) / dt - t.vx) * VELOCITY_SMOOTHING;
      t.vy += ((palm.y - t.y) / dt - t.vy) * VELOCITY_SMOOTHING;
      t.x = palm.x;
      t.y = palm.y;
      t.lastSeen = now;
      next.push(t);
    }
    this.hands = next;
  }
}

/** Direction changes in a 1D path, ignoring wiggles smaller than `amplitude`. */
function countReversals(xs: number[], amplitude: number) {
  if (xs.length < 3) return 0;
  let direction = 0;
  let extreme = xs[0];
  let reversals = 0;
  for (const x of xs) {
    if (direction >= 0 && x > extreme) extreme = x;
    if (direction <= 0 && x < extreme) extreme = x;
    if (direction >= 0 && extreme - x > amplitude) {
      if (direction === 1) reversals++;
      direction = -1;
      extreme = x;
    } else if (direction <= 0 && x - extreme > amplitude) {
      if (direction === -1) reversals++;
      direction = 1;
      extreme = x;
    }
  }
  return reversals;
}
