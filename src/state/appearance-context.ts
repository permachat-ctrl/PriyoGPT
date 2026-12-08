import { createContext, useContext } from 'react';
import type { Appearance } from '../lib/preferences';

type AppearanceContextValue = {
  appearance: Appearance;
  resolvedTheme: 'light' | 'dark';
  saved: boolean;
  updateAppearance: (patch: Partial<Appearance>) => void;
  resetAppearance: () => void;
};

export const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function useAppearance() {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error('useAppearance must be used inside AppearanceProvider');
  return context;
}
