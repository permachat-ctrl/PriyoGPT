import { useEffect, useRef, useState } from 'react';

function prefersReducedMotion(): boolean {
  return (
    typeof document !== 'undefined' &&
    (document.documentElement.dataset.motion === 'reduced' ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches))
  );
}

function clampToCodePoint(text: string, index: number): number {
  if (index <= 0) return 0;
  if (index >= text.length) return text.length;
  const code = text.charCodeAt(index - 1);
  // Avoid splitting a UTF-16 surrogate pair mid-character.
  if (code >= 0xd800 && code <= 0xdbff && index < text.length) {
    return index + 1;
  }
  return index;
}

/**
 * Smoothly reveals streamed assistant text character-by-character while
 * respecting reduced-motion preferences and leaving historical messages intact.
 */
export function useTypedText(content: string, streaming: boolean) {
  const reducedMotion = prefersReducedMotion();
  const [displayedLength, setDisplayedLength] = useState(() =>
    streaming && !reducedMotion ? 0 : content.length,
  );
  const lengthRef = useRef(displayedLength);

  useEffect(() => {
    lengthRef.current = displayedLength;
  }, [displayedLength]);

  useEffect(() => {
    if (reducedMotion) {
      if (lengthRef.current === content.length) return;
      const frame = requestAnimationFrame(() => {
        lengthRef.current = content.length;
        setDisplayedLength(content.length);
      });
      return () => cancelAnimationFrame(frame);
    }

    if (content.length < lengthRef.current) {
      const frame = requestAnimationFrame(() => {
        lengthRef.current = content.length;
        setDisplayedLength(content.length);
      });
      return () => cancelAnimationFrame(frame);
    }

    if (lengthRef.current >= content.length) return;

    let frame = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(64, Math.max(8, now - lastTime));
      lastTime = now;
      const frameScale = dt / 16.67;
      const current = lengthRef.current;
      const backlog = content.length - current;

      if (backlog <= 0) return;

      const baseStep = streaming
        ? Math.max(2, Math.ceil(backlog * 0.14))
        : Math.max(4, Math.ceil(backlog * 0.25));
      const step = Math.max(1, Math.round(baseStep * frameScale));
      const next = clampToCodePoint(content, Math.min(content.length, current + step));

      lengthRef.current = next;
      setDisplayedLength(next);

      if (next < content.length) {
        frame = requestAnimationFrame(tick);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [content, streaming, reducedMotion]);

  const effectiveLength = reducedMotion ? content.length : displayedLength;
  const displayed = effectiveLength >= content.length ? content : content.slice(0, effectiveLength);
  const typing = !reducedMotion && (streaming || effectiveLength < content.length);

  return { displayed, typing };
}
