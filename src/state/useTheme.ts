import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { Appearance } from '../lib/preferences';

const systemThemeQuery = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(systemThemeQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function getSystemDark() {
  return window.matchMedia(systemThemeQuery).matches;
}

/** Keeps the saved preference separate from the theme currently displayed. */
export function useTheme({ theme, reducedMotion }: Appearance) {
  const systemDark = useSyncExternalStore(subscribe, getSystemDark, () => false);
  const resolved = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
  const previous = useRef(document.documentElement.dataset.theme);

  useLayoutEffect(() => {
    const root = document.documentElement;
    let timer = 0;
    if (
      previous.current &&
      previous.current !== resolved &&
      !reducedMotion &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      root.dataset.themeChanging = '';
      timer = window.setTimeout(() => delete root.dataset.themeChanging, 320);
    }
    root.dataset.theme = resolved;
    root.dataset.themePreference = theme;
    previous.current = resolved;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--page').trim());
    return () => {
      window.clearTimeout(timer);
      delete root.dataset.themeChanging;
    };
  }, [resolved, theme, reducedMotion]);

  return resolved;
}
