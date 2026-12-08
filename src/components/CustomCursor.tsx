import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const interactiveSelector =
  'a, button, [role="button"], label, summary, select, textarea, input, [data-cursor="hover"]';

/**
 * Theme-aware pointer companion. A golden dot tracks the pointer directly while a
 * glass ring trails it. Native cursors stay in place on touch and for anyone
 * who asks for less motion (device preference or the in-app toggle).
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
    let pointerX = -100;
    let pointerY = -100;
    let ringX = -100;
    let ringY = -100;
    let visible = false;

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

    const settleRing = () => {
      ringX += (pointerX - ringX) * 0.18;
      ringY += (pointerY - ringY) * 0.18;
      if (ring.current) {
        ring.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
      }
      if (Math.abs(pointerX - ringX) > 0.4 || Math.abs(pointerY - ringY) > 0.4) {
        ringFrame = requestAnimationFrame(settleRing);
      } else {
        ringX = pointerX;
        ringY = pointerY;
        ringFrame = 0;
      }
    };

    const startRing = () => {
      if (!ringFrame) ringFrame = requestAnimationFrame(settleRing);
    };

    const setHover = (target: EventTarget | null) => {
      layer.current?.classList.toggle(
        'is-hover',
        target instanceof Element && Boolean(target.closest(interactiveSelector)),
      );
    };

    const show = (target: EventTarget | null) => {
      if (!visible) {
        visible = true;
        layer.current?.classList.add('is-visible');
      }
      setHover(target);
      paintDot();
      startRing();
    };

    const move = (event: PointerEvent) => {
      if (!active()) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      show(event.target);
    };

    const hide = () => {
      visible = false;
      layer.current?.classList.remove('is-visible', 'is-hover', 'is-down');
      if (ringFrame) cancelAnimationFrame(ringFrame);
      ringFrame = 0;
    };

    const down = () => layer.current?.classList.add('is-down');
    const up = () => layer.current?.classList.remove('is-down');
    const over = (event: PointerEvent) => {
      if (active()) setHover(event.target);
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
      if (ringFrame) cancelAnimationFrame(ringFrame);
      delete root.dataset.cursor;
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
