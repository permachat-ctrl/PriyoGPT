import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { useTheme } from './useTheme';
import { AppearanceContext } from './appearance-context';
import {
  defaultAppearance,
  persistAppearance,
  preferenceKey,
  readAppearance,
  type Appearance,
} from '../lib/preferences';

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState(readAppearance);
  const [saved, setSaved] = useState(true);
  const resolvedTheme = useTheme(appearance);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.motion = appearance.reducedMotion ? 'reduced' : 'full';
    root.style.setProperty('--glass-alpha', String(0.3 + (100 - appearance.glass) * 0.005));
    root.style.setProperty('--glass-blur', `${8 + appearance.softness * 0.28}px`);
    root.style.setProperty('--ambient-opacity', String(0.35 + appearance.softness * 0.0065));
  }, [appearance]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === preferenceKey || event.key === null) {
        setAppearance(readAppearance());
        setSaved(true);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const updateAppearance = (patch: Partial<Appearance>) => {
    const next = { ...appearance, ...patch };
    setAppearance(next);
    setSaved(persistAppearance(next));
  };

  const resetAppearance = () => {
    setAppearance({ ...defaultAppearance });
    setSaved(persistAppearance(defaultAppearance));
  };

  return (
    <AppearanceContext.Provider
      value={{ appearance, resolvedTheme, saved, updateAppearance, resetAppearance }}
    >
      {children}
    </AppearanceContext.Provider>
  );
}
