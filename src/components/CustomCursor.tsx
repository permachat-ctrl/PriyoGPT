import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const nativeCursorSelector =
  'a, button, [role="button"], label, summary, select, textarea, input, [contenteditable="true"], .chat-composer, [data-cursor="hover"]';
const idleTimeoutMs = 650;

/**
 * Theme-aware pointer companion. A subtle golden dot tracks the pointer directly while a
 * soft ring trails it over open canvas, yielding to native cursors over inputs and buttons
 * and fading when idle.
 */
export function CustomCursor() {
  const layer = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const finePointer = window.matchMedia('(pointer: fine)');
    const coarsePointer = window.matchMedia('(any-pointer: coarse)');
    const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let ringFrame = 0;
    let idleTimer = 0;
    let pointerX = -100;
    let pointerY = -100;
    let ringX = -100;
    let ringY = -100;
    let visible = false;
    let suppressed = false;

    const active = () =>
      finePointer.matches &&
      !coarsePointer.matches &&
      !lessMotion.matches &&
      root.dataset.motion !== 'reduced';

    const paintDot = () => {
      if (dot.current) {
        dot.current.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0) translate(-50%, -50%)`;
      }
    };

    const paintRing = () => {
      if (ring.current) {
        ring.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
      }
    };

    const settleRing = () => {
      ringX += (pointerX - ringX) * 0.22;
      ringY += (pointerY - ringY) * 0.22;
      paintRing();
      if (Math.abs(pointerX - ringX) > 0.4 || Math.abs(pointerY - ringY) > 0.4) {
        ringFrame = requestAnimationFrame(settleRing);
      } else {
        ringX = pointerX;
        ringY = pointerY;
        paintRing();
        ringFrame = 0;
      }
    };

    const startRing = () => {
      if (!ringFrame && !suppressed) ringFrame = requestAnimationFrame(settleRing);
    };

    const resetIdle = () => {
      layer.current?.classList.remove('is-idle');
      window.clearTimeout(idleTimer);
      if (visible && !suppressed) {
        idleTimer = window.setTimeout(() => {
          layer.current?.classList.add('is-idle');
        }, idleTimeoutMs);
      }
    };

    const setSuppressed = (target: EventTarget | null) => {
      const next = target instanceof Element && Boolean(target.closest(nativeCursorSelector));
      if (next === suppressed) return;
      suppressed = next;
      layer.current?.classList.toggle('is-suppressed', next);
      if (next) {
        root.dataset.cursorNative = 'true';
        window.clearTimeout(idleTimer);
        if (ringFrame) cancelAnimationFrame(ringFrame);
        ringFrame = 0;
      } else {
        delete root.dataset.cursorNative;
        ringX = pointerX;
        ringY = pointerY;
        paintRing();
        resetIdle();
      }
    };

    const show = (target: EventTarget | null) => {
      if (!visible) {
        visible = true;
        ringX = pointerX;
        ringY = pointerY;
        paintRing();
        layer.current?.classList.add('is-visible');
      }
      setSuppressed(target);
      paintDot();
      startRing();
      resetIdle();
    };

    const move = (event: PointerEvent) => {
      if (!active()) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      show(event.target);
    };

    const hide = () => {
      visible = false;
      suppressed = false;
      delete root.dataset.cursorNative;
      window.clearTimeout(idleTimer);
      layer.current?.classList.remove('is-visible', 'is-suppressed', 'is-idle', 'is-down');
      if (ringFrame) cancelAnimationFrame(ringFrame);
      ringFrame = 0;
    };

    const down = (event: PointerEvent) => {
      if (!active()) return;
      setSuppressed(event.target);
      if (!suppressed) layer.current?.classList.add('is-down');
      resetIdle();
    };
    const up = () => layer.current?.classList.remove('is-down');
    const over = (event: PointerEvent) => {
      if (active()) setSuppressed(event.target);
    };

    const sync = () => {
      if (active()) {
        root.dataset.cursor = 'custom';
      } else {
        delete root.dataset.cursor;
        hide();
      }
    };

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-motion'] });

    sync();
    finePointer.addEventListener('change', sync);
    coarsePointer.addEventListener('change', sync);
    lessMotion.addEventListener('change', sync);
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerover', over, { passive: true });
    document.addEventListener('pointerdown', down, { passive: true });
    document.addEventListener('pointerup', up, { passive: true });
    document.addEventListener('pointerleave', hide);

    return () => {
      observer.disconnect();
      finePointer.removeEventListener('change', sync);
      coarsePointer.removeEventListener('change', sync);
      lessMotion.removeEventListener('change', sync);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointerleave', hide);
      window.clearTimeout(idleTimer);
      if (ringFrame) cancelAnimationFrame(ringFrame);
      delete root.dataset.cursor;
      delete root.dataset.cursorNative;
    };
  }, []);

  return createPortal(
    <div className="custom-cursor" ref={layer} aria-hidden="true">
      <div className="custom-cursor-ring" ref={ring} />
      <div className="custom-cursor-dot" ref={dot} />
    </div>,
    document.body,
  );
}
