export type FrozenPage = {
  frame: HTMLDivElement;
  mount: (parent: HTMLElement) => void;
  restore: () => void;
};

/** Keep the current viewport, animation transforms, hover state, inputs and nested scroll positions. */
export function freezePage(root: HTMLElement, width: number, height: number): FrozenPage {
  const frame = document.createElement('div');
  frame.className = 'ash-frozen-frame';
  frame.style.width = `${width}px`;
  frame.style.height = `${height}px`;
  frame.style.backgroundColor = getComputedStyle(document.documentElement).getPropertyValue(
    '--page',
  );
  const snapshot = root.cloneNode(true) as HTMLElement;
  snapshot.id = 'ash-frozen-page';
  snapshot.classList.add('ash-frozen-page');
  snapshot.inert = true;
  snapshot.setAttribute('aria-hidden', 'true');
  const bounds = root.getBoundingClientRect();
  snapshot.style.width = `${bounds.width}px`;
  snapshot.style.position = 'absolute';
  snapshot.style.left = `${bounds.left}px`;
  snapshot.style.top = `${bounds.top}px`;

  const allAnimations = root.getAnimations({ subtree: true });
  const animatedTargets = new Set<Element>();
  for (const animation of allAnimations) {
    const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
    if (target instanceof Element) animatedTargets.add(target);
  }
  const hoveredTargets = new Set<Element>(root.querySelectorAll(':hover'));
  if (root.matches(':hover')) hoveredTargets.add(root);

  const originals = [root, ...root.querySelectorAll<HTMLElement | SVGElement>('*')];
  const copies = [snapshot, ...snapshot.querySelectorAll<HTMLElement | SVGElement>('*')];
  const scrollPositions: { element: Element; top: number; left: number }[] = [];
  const styleProperties = [
    'transform',
    'opacity',
    'filter',
    'box-shadow',
    'background-color',
    'border-color',
  ] as const;

  for (let index = 0; index < originals.length; index++) {
    const original = originals[index];
    const copy = copies[index];
    if (animatedTargets.has(original) || hoveredTargets.has(original)) {
      const style = getComputedStyle(original);
      if (style.animationName !== 'none' || hoveredTargets.has(original)) {
        for (const property of styleProperties) {
          copy.style.setProperty(property, style.getPropertyValue(property), 'important');
        }
      }
    }
    if (original instanceof HTMLTextAreaElement && copy instanceof HTMLTextAreaElement)
      copy.value = original.value;
    if (original instanceof HTMLInputElement && copy instanceof HTMLInputElement) {
      copy.value = original.value;
      copy.checked = original.checked;
    }
    if (original instanceof HTMLSelectElement && copy instanceof HTMLSelectElement)
      copy.selectedIndex = original.selectedIndex;
    if (original.scrollTop || original.scrollLeft)
      scrollPositions.push({ element: copy, top: original.scrollTop, left: original.scrollLeft });
    if (original instanceof HTMLCanvasElement && copy instanceof HTMLCanvasElement)
      copy.getContext('2d')?.drawImage(original, 0, 0);
  }
  frame.append(snapshot);

  const animations = allAnimations.filter((animation) => animation.playState === 'running');
  animations.forEach((animation) => animation.pause());
  return {
    frame,
    mount: (parent) => {
      parent.append(frame);
      for (const position of scrollPositions) {
        position.element.scrollTop = position.top;
        position.element.scrollLeft = position.left;
      }
    },
    restore: () => {
      for (const animation of animations) {
        const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
        if (target?.isConnected && animation.playState === 'paused') animation.play();
        else animation.cancel();
      }
    },
  } satisfies FrozenPage;
}
