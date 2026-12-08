import { useEffect, type RefObject } from 'react';

/**
 * Progressively reveals `[data-reveal]` descendants as they enter the viewport.
 * Immediately reveals everything when reduced motion is active or unsupported.
 */
export function useReveal(container: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (!targets.length) return;

    const revealAll = () => {
      for (const el of targets) el.dataset.revealed = 'true';
    };

    const reduced =
      document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof IntersectionObserver === 'undefined') {
      revealAll();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).dataset.revealed = 'true';
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '80px 0px' },
    );

    for (const el of targets) observer.observe(el);
    return () => observer.disconnect();
  }, [container]);
}
