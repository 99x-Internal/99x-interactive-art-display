// Live-tunable parameters. Edited through the lil-gui panel and persisted per browser.

export const config = {
  // Source
  mirror: true,

  // Vision
  visionFps: 24,

  // Debug view
  showVideo: true,
  showMask: true,
  showLandmarks: true,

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
