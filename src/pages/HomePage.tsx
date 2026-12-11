import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  Feather,
  Layers3,
  SlidersHorizontal,
  Sparkle,
} from 'lucide-react';
import { GlassBloom } from '../components/GlassBloom';
import { FeatureMarquee } from '../components/FeatureMarquee';
import { GlassButton } from '../components/ui/GlassButton';
import { Logo } from '../components/ui/Logo';
import { AppLink } from '../components/ui/AppLink';
import { goldenPalette } from '../lib/preferences';
import { useReveal } from '../lib/useReveal';

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function isReducedMotion() {
  return (
    document.documentElement.dataset.motion === 'reduced' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function updateGlowCoordinates(card: HTMLElement, clientX: number, clientY: number) {
  const bounds = card.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  card.style.setProperty('--mx', `${((clientX - bounds.left) / bounds.width) * 100}%`);
  card.style.setProperty('--my', `${((clientY - bounds.top) / bounds.height) * 100}%`);
}

export function HomePage() {
  const page = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const experience = useRef<HTMLElement>(null);
  const closing = useRef<HTMLElement>(null);
  const glowFrame = useRef(0);
  useReveal(page);

  const handlePrinciplePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse' || isReducedMotion()) return;
    const card = event.currentTarget;
    const { clientX, clientY } = event;
    cancelAnimationFrame(glowFrame.current);
    glowFrame.current = requestAnimationFrame(() => {
      updateGlowCoordinates(card, clientX, clientY);
    });
  };

  useEffect(() => () => cancelAnimationFrame(glowFrame.current), []);

  useEffect(() => {
    const node = hero.current;
    if (!node) return;
    let frame = 0;
    let bounds = node.getBoundingClientRect();
    const measure = () => {
      bounds = node.getBoundingClientRect();
    };
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined;
    observer?.observe(node);
    window.addEventListener('resize', measure, { passive: true });
    const track = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const { clientX, clientY } = event;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!bounds.width || !bounds.height) return;
        const rx = (clientX - bounds.left) / bounds.width;
        const ry = (clientY - bounds.top) / bounds.height;
        node.style.setProperty('--hero-x', `${(rx * 100).toFixed(2)}%`);
        node.style.setProperty('--hero-y', `${(ry * 100).toFixed(2)}%`);
        if (isReducedMotion()) {
          node.style.setProperty('--hero-px', '0');
          node.style.setProperty('--hero-py', '0');
          return;
        }
        node.style.setProperty('--hero-px', `${clamp((rx - 0.5) * 2, -1, 1).toFixed(4)}`);
        node.style.setProperty('--hero-py', `${clamp((ry - 0.5) * 2, -1, 1).toFixed(4)}`);
      });
    };
    const resetPointer = () => {
      cancelAnimationFrame(frame);
      node.style.setProperty('--hero-px', '0');
      node.style.setProperty('--hero-py', '0');
    };
    node.addEventListener('pointerenter', measure, { passive: true });
    node.addEventListener('pointermove', track, { passive: true });
    node.addEventListener('pointerleave', resetPointer);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      node.removeEventListener('pointerenter', measure);
      node.removeEventListener('pointermove', track);
      node.removeEventListener('pointerleave', resetPointer);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const root = page.current;
    if (!root) return;
    let frame = 0;
    const marqueeEl = root.querySelector<HTMLElement>('.hero-marquee');
    const lastValues = new Map<HTMLElement, Record<string, string>>();

    const setVar = (el: HTMLElement | null, name: string, value: string) => {
      if (!el) return;
      let cache = lastValues.get(el);
      if (!cache) {
        cache = {};
        lastValues.set(el, cache);
      }
      if (cache[name] === value) return;
      cache[name] = value;
      el.style.setProperty(name, value);
    };

    type Metrics = {
      maxScroll: number;
      viewportHeight: number;
      heroTop: number;
      heroHeight: number;
      marqueeCenter: number;
      expTop: number;
      expHeight: number;
      closingTop: number;
    };

    const readMetrics = (): Metrics => {
      const scrollY = window.scrollY;
      const viewportHeight = window.innerHeight;
      const heroRect = hero.current?.getBoundingClientRect();
      const marqueeRect = marqueeEl?.getBoundingClientRect();
      const expRect = experience.current?.getBoundingClientRect();
      const closingRect = closing.current?.getBoundingClientRect();
      return {
        maxScroll: Math.max(1, document.documentElement.scrollHeight - viewportHeight),
        viewportHeight,
        heroTop: heroRect ? heroRect.top + scrollY : 0,
        heroHeight: heroRect ? Math.max(1, heroRect.height) : 1,
        marqueeCenter: marqueeRect ? marqueeRect.top + scrollY + marqueeRect.height * 0.5 : 0,
        expTop: expRect ? expRect.top + scrollY : 0,
        expHeight: expRect ? expRect.height : 0,
        closingTop: closingRect ? closingRect.top + scrollY : 0,
      };
    };

    let metrics = readMetrics();

    const applyScroll = () => {
      frame = 0;
      const scrollY = window.scrollY;
      const pageProgress = clamp(scrollY / metrics.maxScroll, 0, 1);
      setVar(root, '--page-scroll', pageProgress.toFixed(4));

      if (isReducedMotion()) {
        setVar(hero.current, '--hero-progress', '0');
        setVar(root, '--marquee-scroll', '0');
        setVar(experience.current, '--experience-scroll', '0.5');
        setVar(closing.current, '--closing-progress', '0');
        return;
      }

      if (hero.current) {
        const heroProgress = clamp((scrollY - metrics.heroTop) / metrics.heroHeight, 0, 1);
        setVar(hero.current, '--hero-progress', heroProgress.toFixed(4));
      }

      if (marqueeEl) {
        const centerOffset = metrics.viewportHeight * 0.5 - (metrics.marqueeCenter - scrollY);
        const marqueeScroll = clamp(
          centerOffset / Math.max(1, metrics.viewportHeight * 0.75),
          -1,
          1,
        );
        setVar(root, '--marquee-scroll', marqueeScroll.toFixed(4));
      }

      if (experience.current) {
        const expTopInViewport = metrics.expTop - scrollY;
        const expProgress = clamp(
          (metrics.viewportHeight - expTopInViewport) /
            Math.max(1, metrics.viewportHeight + metrics.expHeight),
          0,
          1,
        );
        setVar(experience.current, '--experience-scroll', expProgress.toFixed(4));
      }

      if (closing.current) {
        const closingTopInViewport = metrics.closingTop - scrollY;
        const closingProgress = clamp(
          1 - closingTopInViewport / Math.max(1, metrics.viewportHeight),
          0,
          1,
        );
        setVar(closing.current, '--closing-progress', closingProgress.toFixed(4));
      }
    };

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(applyScroll);
    };

    const onResize = () => {
      metrics = readMetrics();
      onScroll();
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : undefined;
    resizeObserver?.observe(root);

    applyScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={page} className="home-page">
      <div className="scroll-progress" aria-hidden="true">
        <span className="scroll-progress-fill" />
      </div>
      <section ref={hero} className="hero container" aria-labelledby="hero-heading">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="status-dot" /> YOUR SPACE FOR AI CONVERSATIONS
          </div>
          <h1 id="hero-heading">
            Your questions.
            <br />A conversation.
            <br />
            <em>Let’s talk.</em>
          </h1>
          <p className="hero-description">
            Meet PriyoGPT. A thoughtful home for AI conversations.
            <br className="desktop-break" /> Your questions, your ideas, and a little more
            possibility.
          </p>
          <div className="hero-actions">
            <GlassButton href="/chat" variant="primary">
              Start chatting <ArrowRight size={18} />
            </GlassButton>
            <GlassButton href="/appearance" variant="quiet">
              Make it yours <ArrowUpRight size={17} />
            </GlassButton>
          </div>
          <div className="creator-note">
            <span className="creator-avatar">PS</span>
            <p>
              A personal project.
              <br />
              <span>
                Thoughtfully created by <AppLink href="/about">Priyojit Sarkar.</AppLink>
              </span>
            </p>
          </div>
        </div>
        <div className="hero-visual" aria-label="PriyoGPT AI conversations in Golden">
          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />
          <span className="art-coordinate coordinate-top">MADE FOR AI CONVERSATIONS</span>
          <div className="sculpture-stage">
            <GlassBloom />
          </div>
          <div className="floating-label glass">
            <span className="mini-spark">
              <Sparkle size={18} />
            </span>
            <span>AI conversations</span>
            <span className="floating-label-dot" />
          </div>
          <div className="floating-note glass">
            <span className="note-mark">
              <Logo />
            </span>
            <p>
              One message.
              <br />
              <span>A new chat.</span>
            </p>
            <span className="note-line" />
            <span className="note-caption">Your next conversation starts here.</span>
          </div>
          <AppLink
            href="/appearance"
            className="floating-palette glass"
            aria-label="Golden design. Customize glass and motion"
          >
            <span className="palette-orb" />
            <span>
              <small>YOUR CHAT STYLE</small>
              <strong>{goldenPalette.name}</strong>
            </span>
            <ArrowUpRight size={16} />
          </AppLink>
          <span className="art-coordinate coordinate-bottom">
            YOUR QUESTIONS. YOUR CONVERSATIONS.
          </span>
        </div>
      </section>

      <FeatureMarquee />

      <div className="intro-strip container" data-reveal>
        <span>Considered in every detail.</span>
        <div>
          <span>
            <Check size={14} /> Soft by design
          </span>
          <span>
            <Check size={14} /> Fluid by nature
          </span>
          <span>
            <Check size={14} /> Made to feel like you
          </span>
        </div>
        <AppLink href="/#experience" aria-label="Explore chat features">
          <ArrowDown size={18} />
        </AppLink>
      </div>

      <section
        ref={experience}
        id="experience"
        className="experience-section container"
        tabIndex={-1}
        aria-labelledby="experience-heading"
      >
        <div className="section-heading">
          <div>
            <span className="eyebrow">BUILT AROUND YOUR CONVERSATIONS</span>
            <h2 id="experience-heading">
              Your ideas. <em>Your conversation.</em>
            </h2>
          </div>
          <p>
            A thoughtful workspace for AI conversations.
            <br />
            Simple to start. Easy to make your own.
          </p>
        </div>
        <div className="principle-grid">
          <article
            className="principle-card"
            data-reveal
            data-reveal-delay="0"
            onPointerMove={handlePrinciplePointerMove}
          >
            <div className="feature-illustration illustration-space" aria-hidden="true">
              <div className="space-square space-square-back" />
              <div className="space-square space-square-front">
                <Feather size={28} strokeWidth={1.3} />
              </div>
              <span className="illustration-dot" />
            </div>
            <span className="card-index">01 / CHAT</span>
            <h3>Start with a message.</h3>
            <p>
              Write a question or share a thought in a focused chat workspace. Send with Enter, or
              add a new line when you need more room.
            </p>
          </article>
          <article
            className="principle-card"
            data-reveal
            data-reveal-delay="1"
            onPointerMove={handlePrinciplePointerMove}
          >
            <div className="feature-illustration illustration-glass" aria-hidden="true">
              <div className="glass-swatch swatch-back" />
              <div className="glass-swatch swatch-middle" />
              <div className="glass-swatch swatch-front">
                <Layers3 size={28} strokeWidth={1.3} />
              </div>
            </div>
            <span className="card-index">02 / HISTORY</span>
            <h3>Pick up the conversation.</h3>
            <p>
              Start a new chat or reopen an earlier one from the sidebar. Your conversations are
              saved in this browser, ready when you return.
            </p>
          </article>
          <article
            className="principle-card"
            data-reveal
            data-reveal-delay="2"
            onPointerMove={handlePrinciplePointerMove}
          >
            <div className="feature-illustration illustration-personal" aria-hidden="true">
              <div className="mini-control glass">
                <SlidersHorizontal size={18} />
                <div className="mini-track">
                  <span />
                </div>
              </div>
              <div className="illustration-swatches">
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
            <span className="card-index">03 / YOUR WORKSPACE</span>
            <h3>Your chat, your way.</h3>
            <p>
              Switch between light and dark, adjust the glass, and set your preferred pace. Your
              appearance settings follow you into every conversation.
            </p>
            <AppLink href="/appearance" className="text-link">
              Customize your chat <ArrowUpRight size={15} />
            </AppLink>
          </article>
        </div>
      </section>

      <section ref={closing} className="closing-section container">
        <div className="closing-inner">
          <span className="closing-flower" aria-hidden="true">
            <Logo />
          </span>
          <div>
            <span className="eyebrow">A CONVERSATION STARTS WITH YOU</span>
            <h2>
              One thought.
              <br />
              <em>A new conversation.</em>
            </h2>
            <p>Open PriyoGPT and make room for your next question.</p>
          </div>
          <GlassButton href="/chat" variant="primary">
            Start chatting <ArrowUpRight size={18} />
          </GlassButton>
        </div>
      </section>
    </div>
  );
}
