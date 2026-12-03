// Live-tunable parameters. Edited through the lil-gui panel and persisted per browser.

export const config = {
  // Source
  mirror: true,

  // Vision
  visionFps: 24,

  // Debug overlay (shown with the HUD)
  showVideo: false,
  showMask: false,
  showLandmarks: true,

  // Threads
  /** Simulation texture size; particle count is its square. */
  particleTextureSize: 256,
  /** Caps render resolution on high-DPI screens. */
  maxPixelRatio: 2,
  flowSpeed: 0.05,
  flowScale: 1.6,
  flowEvolve: 0.08,
  /** Speed at which threads are pulled toward the target. */
  pull: 0.6,
  /** Distance (in field widths) beyond which the pull fades to 20%. */
  reach: 0.3,
  /** How much of a thread's outward velocity the silhouette edge cancels (0 = none, 1 = solid wall). */
  edge: 0.9,
  /** Flow multiplier inside the silhouette. */
  insideFlow: 1,
  /** Fraction of respawning threads placed directly inside the target while attracted. */
  spawnInside: 0.5,
  /** How quickly velocity follows the forces, per second. */
  response: 3,
  lifeMin: 4,
  lifeMax: 10,
  /** How long trails take to fade (seconds, e-folding time). */
  trailSeconds: 0.5,
  threadAlpha: 0.08,
  /** Brightness multiplier for threads inside the silhouette. */
  bodyBoost: 1.4,
  exposure: 1.4,

  // Hands and gestures
  /** Radius (world units, screen height = 1) within which a hand pushes threads aside. */
  handRadius: 0.14,
  handPush: 0.8,
  /** How much threads near a hand are carried along with its motion. */
  handSweep: 0.6,
  sparkRadius: 0.3,
  sparkForce: 6,
  /** How long a values word stays after both hands are raised. */
  bloomSec: 5,
  /** Extra wait after a bloom before another can start. */
  bloomCooldownSec: 3,

  // Colour
  /** Take thread colours from the visitor's clothing. */
  clothingPalette: true,
  /** Hour of day for the mood (0–24), or -1 to follow the clock. */
  moodHour: -1,

  // Attract mode
  /** Each cycle the threads drift, then gather into the next vignette (mark, today's count, theme greeting). */
  gatherEverySec: 24,
  gatherForSec: 9,

  // Content
  /** 'auto' (by date), 'none', or a theme id from content.json. */
  theme: 'auto',
  captions: true,
  /** Gesture hints shown to a close visitor, each until they've done it. */
  waveHint: true,
  bloomHint: false,
  tapestry: true,

  // Audio
  audio: false,
  volume: 0.5,

  // State machine
  /** Shoulder width (as a fraction of frame height) above which a person counts as close. */
  closeShoulderWidth: 0.2,
  /** How long someone must be seen before they count as present. */
  presenceEnterMs: 300,
  /** How long someone must be gone before they count as left. */
  presenceExitMs: 1500,
  /** How long the exit state lasts before returning to attract. */
  exitDurationMs: 2500,
  /** Body motion energy below which a person counts as still. */
  stillMotion: 0.012,
  /** How long a close person must stay still to enter portrait. */
  portraitStillMs: 3000,
};

export type Config = typeof config;

const STORAGE_KEY = 'weave-config';
export const defaults: Config = { ...config };

export function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    for (const key of Object.keys(defaults) as (keyof Config)[]) {
      if (typeof saved[key] === typeof defaults[key]) (config as Record<string, unknown>)[key] = saved[key];
    }
  } catch {
    // Storage unavailable or corrupt: keep defaults.
  }
}

export function saveConfig() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Storage unavailable: tuning just won't persist.
  }
}
