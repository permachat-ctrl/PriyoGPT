import { useSyncExternalStore, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  cancelAshTransition,
  dissolveNavigation,
  isAshTransitionActive,
  shouldDissolve,
} from '../transitions/ash-transition';
import type { Point } from '../transitions/ash-field';

const readLocation = () => window.location.pathname + window.location.search + window.location.hash;
// Keep the rendered location separate from the browser URL so popstate can freeze the outgoing page.
let location = readLocation();
const listeners = new Set<() => void>();
const publishLocation = () => {
  flushSync(() => {
    location = readLocation();
    for (const listener of listeners) listener();
  });
};
const onHistory = () => {
  const destination = readLocation();
  if (destination === location) return;
  cancelAshTransition();
  transitionTo(destination, publishLocation);
};
const onDocumentClick = (event: globalThis.MouseEvent) => {
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (anchor instanceof HTMLAnchorElement) followLink(event, anchor);
};
const subscribe = (onChange: () => void) => {
  if (!listeners.size) {
    window.addEventListener('popstate', onHistory);
    window.addEventListener('hashchange', onHistory);
    document.addEventListener('click', onDocumentClick);
  }
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
    if (!listeners.size) {
      window.removeEventListener('popstate', onHistory);
      window.removeEventListener('hashchange', onHistory);
      document.removeEventListener('click', onDocumentClick);
    }
  };
};

export function useLocation() {
  return useSyncExternalStore(
    subscribe,
    () => location,
    () => '/',
  );
}

type NavigationOptions = { origin?: Point; inPlace?: boolean; focus?: string };

function transitionTo(href: string, commit: () => void, options: NavigationOptions = {}) {
  if (!options.inPlace && shouldDissolve(location, href))
    void dissolveNavigation(commit, options.origin, options.focus);
  else commit();
}

export function navigate(href: string, options: NavigationOptions = {}) {
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) return;
  if (isAshTransitionActive()) return;
  const destination = url.pathname + url.search + url.hash;
  if (destination === location) {
    if (window.location.hash)
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    else window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  const commit = () => {
    window.history.pushState(null, '', destination);
    publishLocation();
  };
  transitionTo(destination, commit, options);
}

export function followInternalLink(event: MouseEvent<HTMLAnchorElement>) {
  followLink(event, event.currentTarget);
}

function followLink(
  event: MouseEvent<HTMLAnchorElement> | globalThis.MouseEvent,
  anchor: HTMLAnchorElement,
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    (anchor.target && anchor.target !== '_self') ||
    anchor.hasAttribute('download')
  )
    return;
  const url = new URL(anchor.href);
  if (url.origin !== window.location.origin) return;
  event.preventDefault();
  navigate(url.pathname + url.search + url.hash, {
    origin: event.detail === 0 ? undefined : { x: event.clientX, y: event.clientY },
  });
}

if (import.meta.hot)
  import.meta.hot.dispose(() => {
    cancelAshTransition();
    window.removeEventListener('popstate', onHistory);
    window.removeEventListener('hashchange', onHistory);
    document.removeEventListener('click', onDocumentClick);
    listeners.clear();
  });
