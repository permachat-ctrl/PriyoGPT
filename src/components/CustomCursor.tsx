import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const interactiveSelector =
  'a, button, [role="button"], label, summary, select, textarea, input, [contenteditable="true"], [data-cursor="hover"]';
const idleTimeoutMs = 650;

/**
 * Theme-aware pointer companion. A subtle golden dot tracks the pointer directly while a
 * soft ring trails it, adapting smoothly over interactive controls and fading when idle on
 * open canvas.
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
    let dotFrame = 0;
    let idleTimer = 0;
    let pointerX = -100;
    let pointerY = -100;
    let ringX = -100;
    let ringY = -100;
    let lastRingTime = 0;
    let visible = false;
    let hovering = false;

    const active = () =>
      finePointer.matches &&
      !coarsePointer.matches &&
      !lessMotion.matches &&
      root.dataset.motion !== 'reduced';

    const paintDot = () => {
      dotFrame = 0;
      if (dot.current) {
        dot.current.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0)`;
      }
    };

    const scheduleDot = () => {
      if (!dotFrame) dotFrame = requestAnimationFrame(paintDot);
    };

    const paintRing = () => {
      if (ring.current) {
        ring.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0)`;
      }
    };

    const settleRing = (now: number) => {
      const dt = lastRingTime
        ? Math.min(0.064, Math.max(0.004, (now - lastRingTime) / 1000))
        : 1 / 60;
      lastRingTime = now;
      const factor = 1 - Math.exp(-16 * dt);
      ringX += (pointerX - ringX) * factor;
      ringY += (pointerY - ringY) * factor;
      paintRing();
      if (Math.abs(pointerX - ringX) > 0.35 || Math.abs(pointerY - ringY) > 0.35) {
        ringFrame = requestAnimationFrame(settleRing);
      } else {
        ringX = pointerX;
        ringY = pointerY;
        paintRing();
        ringFrame = 0;
        lastRingTime = 0;
      }
    };

    const startRing = () => {
      if (!ringFrame) {
        lastRingTime = performance.now();
        ringFrame = requestAnimationFrame(settleRing);
      }
    };

    const resetIdle = () => {
      layer.current?.classList.remove('is-idle');
      window.clearTimeout(idleTimer);
      if (visible && !hovering) {
        idleTimer = window.setTimeout(() => {
          layer.current?.classList.add('is-idle');
        }, idleTimeoutMs);
      }
    };

    const setHover = (target: EventTarget | null) => {
      const next = target instanceof Element && Boolean(target.closest(interactiveSelector));
      if (next === hovering) return;
      hovering = next;
      layer.current?.classList.toggle('is-hover', next);
      resetIdle();
    };

    const show = (target: EventTarget | null) => {
      if (!visible) {
        visible = true;
        ringX = pointerX;
        ringY = pointerY;
        paintRing();
        layer.current?.classList.add('is-visible');
      }
      setHover(target);
      scheduleDot();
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
      hovering = false;
      window.clearTimeout(idleTimer);
      layer.current?.classList.remove('is-visible', 'is-hover', 'is-idle', 'is-down');
      if (dotFrame) cancelAnimationFrame(dotFrame);
      if (ringFrame) cancelAnimationFrame(ringFrame);
      dotFrame = 0;
      ringFrame = 0;
      lastRingTime = 0;
    };

    const down = (event: PointerEvent) => {
      if (!active()) return;
      setHover(event.target);
      layer.current?.classList.add('is-down');
      resetIdle();
    };
    const up = () => {
      layer.current?.classList.remove('is-down');
      if (active() && pointerX >= 0 && pointerY >= 0) {
        setHover(document.elementFromPoint(pointerX, pointerY));
      }
      resetIdle();
    };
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
      window.clearTimeout(idleTimer);
      if (dotFrame) cancelAnimationFrame(dotFrame);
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
