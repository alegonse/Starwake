export type Steering = 'point' | 'stick';

export interface Settings {
  steering: Steering;
  invertPitch: boolean;
  sensitivity: number;
  glow: number;
  /** Haze of space that makes distant things fade: 0 none, 1 normal, 2 thick. */
  haze: number;
}

const KEY = 'starwake.settings.v2';

const DEFAULTS: Settings = {
  steering: 'point',
  invertPitch: false,
  sensitivity: 1,
  glow: 0.2,
  haze: 1,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    // Storage unavailable (private browsing): fall back to defaults.
  }
  return { ...DEFAULTS };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Ignore: settings just won't persist.
  }
}
