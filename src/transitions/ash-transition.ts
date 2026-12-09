/// <reference types="vite/client" />
import { createAshField, type Point } from './ash-field';
import { collectAshSources, createAshParticles } from './ash-particles';
import { freezePage, type FrozenPage } from './frozen-page';
import '../styles/ash-transition.css';

const duration = 860;
const erosionDuration = 480;
const veilDelay = 340;
const veilFadeDuration = 320;
const svgNamespace = 'http://www.w3.org/2000/svg';
let active: { finish: (focus?: boolean) => void } | null = null;

export function isAshTransitionActive() {
  return active !== null;
}

export function cancelAshTransition() {
  active?.finish(false);
}

export function shouldDissolve(from: string, to: string) {
  const source = new URL(from, window.location.origin);
  const target = new URL(to, window.location.origin);
  const path = (url: URL) => (url.pathname.replace(/\/+$/, '') || '/') + url.search;
  return source.origin === target.origin && path(source) !== path(target);
}

function prefersLessMotion() {
  return (
    document.documentElement.dataset.motion === 'reduced' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function makeErosionFilter(image: string) {
  const id = `ash-erosion-${crypto.randomUUID()}`;
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.classList.add('ash-filter-definitions');
  svg.setAttribute('aria-hidden', 'true');
  const filter = document.createElementNS(svgNamespace, 'filter');
  for (const [key, value] of Object.entries({
    id,
    x: '0',
    y: '0',
    width: '100%',
    height: '100%',
    'color-interpolation-filters': 'sRGB',
  }))
    filter.setAttribute(key, value);
  const texture = document.createElementNS(svgNamespace, 'feImage');
  texture.setAttribute('href', image);
  texture.setAttribute('x', '0');
  texture.setAttribute('y', '0');
  texture.setAttribute('width', '100%');
  texture.setAttribute('height', '100%');
  texture.setAttribute('preserveAspectRatio', 'none');
  texture.setAttribute('result', 'thresholds');
  const alpha = document.createElementNS(svgNamespace, 'feColorMatrix');
  alpha.setAttribute('in', 'thresholds');
  alpha.setAttribute('type', 'matrix');
  alpha.setAttribute('values', '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  52 0 0 0 1');
  alpha.setAttribute('result', 'erosion');
  const composite = document.createElementNS(svgNamespace, 'feComposite');
  composite.setAttribute('in', 'SourceGraphic');
  composite.setAttribute('in2', 'erosion');
  composite.setAttribute('operator', 'in');
  filter.append(texture, alpha, composite);
  svg.append(filter);
  return { svg, gate: alpha, id };
}

/** Navigation commits beneath a frozen viewport; only the outgoing layer is eroded. */
export async function dissolveNavigation(commit: () => void, origin?: Point, focusTarget?: string) {
  if (active) return;
  const root = document.getElementById('root');
  const reducedMotion = prefersLessMotion();
  if (!root || (!reducedMotion && !CSS.supports('filter', 'url("#ash")'))) {
    commit();
    return;
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const start = origin ?? { x: width * 0.3, y: height * 0.55 };
  const layer = document.createElement('div');
  layer.className = 'ash-transition';
  layer.dataset.phase = 'preparing';
  layer.dataset.effect = reducedMotion ? 'fade' : 'ash';
  layer.setAttribute('aria-hidden', 'true');
  let canvas: HTMLCanvasElement | undefined;
  let veil: HTMLDivElement | undefined;
  let frozen: FrozenPage | undefined;
  let frame = 0;
  let deadline = 0;
  let readinessTimeout = 0;
  let releaseReadiness: (() => void) | undefined;
  let releaseFrame: (() => void) | undefined;
  let committed = false;
  let finished = false;
  const originalInert = root.inert;
  const originalBusy = root.getAttribute('aria-busy');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const initialTheme = document.documentElement.dataset.theme;
  const preventScroll = (event: Event) => event.preventDefault();
  const keydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
      return;
    }
    if (
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      ['Tab', 'Enter', ' ', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(
        event.key,
      )
    )
      event.preventDefault();
  };
  const onResize = () => finish();
  const onMotion = () => {
    if (prefersLessMotion() !== reducedMotion) finish();
  };
  const onVisibility = () => {
    if (document.hidden) finish(false);
  };
  const observer = new MutationObserver(() => {
    if (document.documentElement.dataset.theme !== initialTheme) finish();
    else onMotion();
  });
  const transaction = { finish };

  function finish(focus = true) {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(frame);
    clearTimeout(deadline);
    clearTimeout(readinessTimeout);
    releaseReadiness?.();
    releaseFrame?.();
    document.removeEventListener('wheel', preventScroll, true);
    document.removeEventListener('touchmove', preventScroll, true);
    document.removeEventListener('keydown', keydown, true);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('resize', onResize);
    motion.removeEventListener('change', onMotion);
    observer.disconnect();
    root!.inert = originalInert;
    if (originalBusy === null) root!.removeAttribute('aria-busy');
    else root!.setAttribute('aria-busy', originalBusy);
    layer.remove();
    frozen?.restore();
    if (canvas) canvas.width = canvas.height = 0;
    if (active === transaction) active = null;
    if (focus && committed) {
      const hash = window.location.hash.slice(1);
      const target = focusTarget
        ? root!.querySelector<HTMLElement>(focusTarget)
        : hash
          ? document.getElementById(hash)
          : document.getElementById('main-content');
      target?.focus({ preventScroll: true });
    }
  }

  active = transaction;
  try {
    let draw: (elapsed: number) => void;
    let maskReady: Promise<unknown> = Promise.resolve();
    frozen = freezePage(root, width, height);
    if (reducedMotion) {
      draw = (elapsed) => {
        const progress = Math.min(1, elapsed / 160);
        frozen!.frame.style.opacity = String(1 - progress * progress * (3 - 2 * progress));
      };
    } else {
      veil = document.createElement('div');
      veil.className = 'ash-veil';
      canvas = document.createElement('canvas');
      canvas.className = 'ash-particles';
      const resolution = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * resolution);
      canvas.height = Math.round(height * resolution);
      const context = canvas.getContext('2d', { alpha: true });
      if (!context) throw new Error('Canvas is unavailable.');
      context.scale(resolution, resolution);
      const sources = collectAshSources(root, width, height);
      const field = createAshField(width, height, start);
      const erosion = makeErosionFilter(field.image);
      const particles = createAshParticles(sources, field, width, height, start);
      layer.dataset.particleCount = String(particles.count);
      layer.append(erosion.svg);
      const maskImage = new Image();
      maskImage.src = field.image;
      maskReady = maskImage.decode().catch(() => undefined);
      // Erode the outgoing page into ash cleanly before fading the destination in.
      draw = (elapsed) => {
        frozen!.frame.style.filter = `url("#${erosion.id}")`;
        const progress = Math.min(1, elapsed / erosionDuration);
        erosion.gate.setAttribute(
          'values',
          `0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  52 0 0 0 ${0.5 - progress * 52}`,
        );
        if (progress === 1) frozen!.frame.style.visibility = 'hidden';
        if (veil) {
          const revealProgress = Math.max(0, Math.min(1, (elapsed - veilDelay) / veilFadeDuration));
          const smoothReveal = revealProgress * revealProgress * (3 - 2 * revealProgress);
          veil.style.opacity = String(1 - smoothReveal);
          if (revealProgress === 1) veil.style.visibility = 'hidden';
        }
        particles.draw(context, elapsed);
      };
    }
    document.body.append(layer);
    if (veil) layer.append(veil);
    frozen.mount(layer);
    if (canvas) layer.append(canvas);
    root.inert = true;
    root.setAttribute('aria-busy', 'true');
    document.addEventListener('wheel', preventScroll, { passive: false, capture: true });
    document.addEventListener('touchmove', preventScroll, { passive: false, capture: true });
    document.addEventListener('keydown', keydown, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onResize);
    motion.addEventListener('change', onMotion);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-motion', 'data-theme'],
    });
    deadline = window.setTimeout(finish, 1450);

    committed = true;
    commit();
    await Promise.race([
      Promise.allSettled([
        document.fonts.ready,
        maskReady,
        ...Array.from(root.querySelectorAll('img'), (image) => image.decode()),
      ]),
      new Promise<void>((resolve) => {
        releaseReadiness = resolve;
        readinessTimeout = window.setTimeout(resolve, 160);
      }),
    ]);
    if (finished) return;
    await new Promise<void>((resolve) => {
      releaseFrame = resolve;
      frame = requestAnimationFrame(() => {
        releaseFrame = undefined;
        resolve();
      });
    });
    if (finished) return;
    layer.dataset.phase = reducedMotion ? 'fading' : 'dissolving';
    const effectDuration = reducedMotion ? 160 : duration;
    const began = performance.now();
    const animate = (now: number) => {
      if (finished) return;
      const elapsed = now - began;
      if (elapsed >= effectDuration) {
        finish();
        return;
      }
      try {
        layer.dataset.progress = (elapsed / effectDuration).toFixed(3);
        draw(elapsed);
        frame = requestAnimationFrame(animate);
      } catch {
        // A lost rendering context must release the already-rendered destination immediately.
        finish();
      }
    };
    frame = requestAnimationFrame(animate);
  } catch {
    finish(false);
    if (!committed) commit();
  }
}

if (import.meta.hot) import.meta.hot.dispose(cancelAshTransition);
