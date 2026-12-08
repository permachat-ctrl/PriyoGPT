export const goldenPalette = { name: 'Golden', description: 'A warm golden glow' } as const;
export type ThemePreference = 'light' | 'dark' | 'system';
export type Appearance = {
  theme: ThemePreference;
  glass: number;
  softness: number;
  reducedMotion: boolean;
};

export const preferenceKey = 'priyogpt.appearance.v1';
export const defaultAppearance: Appearance = {
  theme: 'system',
  glass: 65,
  softness: 60,
  reducedMotion: false,
};

function bounded(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : fallback;
}

export function readAppearance(): Appearance {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(preferenceKey) ?? 'null');
    if (!raw || typeof raw !== 'object') return { ...defaultAppearance };
    const value = raw as Record<string, unknown>;
    return {
      theme: value.theme === 'light' || value.theme === 'dark' ? value.theme : 'system',
      glass: bounded(value.glass, defaultAppearance.glass),
      softness: bounded(value.softness, defaultAppearance.softness),
      reducedMotion: value.reducedMotion === true,
    };
  } catch {
    return { ...defaultAppearance };
  }
}

export function persistAppearance(appearance: Appearance): boolean {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(appearance));
    return true;
  } catch {
    return false;
  }
}
