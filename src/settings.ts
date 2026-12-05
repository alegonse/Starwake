export type Steering = 'point' | 'stick';

export interface Settings {
  steering: Steering;
  invertPitch: boolean;
  sensitivity: number;
  glow: number;
}

const KEY = 'starwake.settings.v1';

const DEFAULTS: Settings = {
  steering: 'point',
  invertPitch: false,
  sensitivity: 1,
  glow: 0.9,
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
