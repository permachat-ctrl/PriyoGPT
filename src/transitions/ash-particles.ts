import type { AshField, Point } from './ash-field';

type Source = {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  weight: number;
  sculpture?: boolean;
};
type Particle = {
  x: number;
  y: number;
  birth: number;
  life: number;
  depth: number;
  size: number;
  vx: number;
  vy: number;
  rotation: number;
  spin: number;
  flutter: number;
  color: string;
  opacity: number;
};

function visibleBox(rect: DOMRect, width: number, height: number) {
  const x = Math.max(0, rect.left);
  const y = Math.max(0, rect.top);
  return {
    x,
    y,
    width: Math.max(0, Math.min(width, rect.right) - x),
    height: Math.max(0, Math.min(height, rect.bottom) - y),
  };
}

export function collectAshSources(root: HTMLElement, width: number, height: number): Source[] {
  const sources: Source[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const parentCache = new Map<Element, { color: string } | null>();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || !node.textContent?.trim()) continue;
    let cached = parentCache.get(parent);
    if (cached === undefined) {
      if (parent.closest('svg, [aria-hidden="true"], .sr-only, .skip-link')) {
        cached = null;
      } else {
        const parentRect = parent.getBoundingClientRect();
        if (
          parentRect.bottom < -40 ||
          parentRect.top > height + 40 ||
          parentRect.right < -40 ||
          parentRect.left > width + 40
        ) {
          cached = null;
        } else {
          const style = getComputedStyle(parent);
          cached =
            style.visibility === 'visible' && style.display !== 'none'
              ? { color: style.color }
              : null;
        }
      }
      parentCache.set(parent, cached);
    }
    if (!cached) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      const box = visibleBox(rect, width, height);
      if (box.width < 2 || box.height < 2) continue;
      sources.push({ ...box, color: cached.color, weight: box.width * box.height });
    }
  }
  const sculptureColor = getComputedStyle(document.documentElement)
    .getPropertyValue('--sculpture-dark')
    .trim();
  for (const svg of root.querySelectorAll<SVGElement>('.glass-bloom, .logo-mark')) {
    const box = visibleBox(svg.getBoundingClientRect(), width, height);
    if (box.width < 3 || box.height < 3) continue;
    sources.push({
      ...box,
      color: sculptureColor,
      weight: box.width * box.height * 0.5,
      sculpture: true,
    });
  }
  return sources;
}

export function createAshParticles(
  sources: Source[],
  field: AshField,
  width: number,
  height: number,
  origin: Point,
) {
  const count = Math.min(5600, Math.max(2400, Math.round((width * height) / 175)));
  const totalWeight = sources.reduce((sum, source) => sum + source.weight, 0);
  const particles: Particle[] = [];
  for (let index = 0; index < count; index++) {
    let x = Math.random() * width;
    let y = Math.random() * height;
    let color = 'rgb(135, 128, 142)';
    let opacity = 0.15 + Math.random() * 0.2;
    if (sources.length && index % 6 !== 0) {
      let choice = Math.random() * totalWeight;
      const source =
        sources.find((item) => {
          choice -= item.weight;
          return choice <= 0;
        }) ?? sources[0];
      if (source.sculpture) {
        // Elliptical ribbons, rather than a rectangular cloud around the original sculpture.
        const angle = Math.random() * Math.PI * 2;
        const ribbon = 0.23 + Math.random() * 0.19;
        x = source.x + source.width * (0.5 + Math.cos(angle) * ribbon);
        y = source.y + source.height * (0.48 + Math.sin(angle) * ribbon);
      } else {
        x = source.x + Math.random() * source.width;
        y = source.y + Math.random() * source.height;
      }
      color = source.color;
      opacity = 0.38 + Math.random() * 0.35;
    }
    const depth = 0.5 + Math.random() * 1.15;
    const wind = x >= origin.x ? 1 : -0.4;
    particles.push({
      x,
      y,
      color,
      opacity,
      depth,
      birth: field.at(x, y) * 480,
      life: 180 + Math.random() * 170,
      size: 0.38 + Math.random() * 1.05,
      vx: (26 + Math.random() * 93) * wind,
      vy: -26 - Math.random() * 95,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 5,
      flutter: Math.random() * Math.PI * 2,
    });
  }

  // Group particles by color so Canvas2D avoids re-parsing fillStyle thousands of times per frame.
  particles.sort((a, b) => (a.color < b.color ? -1 : a.color > b.color ? 1 : 0));

  return {
    count,
    draw(context: CanvasRenderingContext2D, elapsed: number) {
      context.clearRect(0, 0, width, height);
      let lastColor = '';
      for (const particle of particles) {
        const age = (elapsed - particle.birth) / particle.life;
        if (age <= 0 || age >= 1) continue;
        const time = (age * particle.life) / 1000;
        const travel = time * (0.65 + age * 1.5) * particle.depth;
        const flutter = Math.sin(particle.flutter + age * 6) - Math.sin(particle.flutter);
        const x = particle.x + particle.vx * travel + flutter * 8 * age;
        const y =
          particle.y + particle.vy * travel + Math.sin(age * 4 + particle.flutter) * 5 * age;
        const size = particle.size * particle.depth * (1 - age * 0.55);
        const angle = particle.rotation + particle.spin * age;
        context.globalAlpha =
          particle.opacity * Math.min(1, age * 14) * (1 - age) * (1 - 0.1 * age);
        if (particle.color !== lastColor) {
          lastColor = particle.color;
          context.fillStyle = lastColor;
        }
        const cosine = Math.cos(angle) * size;
        const sine = Math.sin(angle) * size;
        context.beginPath();
        context.moveTo(x + cosine, y + sine);
        context.lineTo(x - sine * 0.55, y + cosine * 0.55);
        context.lineTo(x - cosine, y - sine);
        context.lineTo(x + sine * 0.55, y - cosine * 0.55);
        context.closePath();
        context.fill();
      }
      context.globalAlpha = 1;
    },
  };
}
