import { useEffect, useRef } from 'react';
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

export function HomePage() {
  const page = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  useReveal(page);

  useEffect(() => {
    const node = hero.current;
    if (!node) return;
    let frame = 0;
    const track = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = node.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        node.style.setProperty(
          '--hero-x',
          `${((event.clientX - bounds.left) / bounds.width) * 100}%`,
        );
        node.style.setProperty(
          '--hero-y',
          `${((event.clientY - bounds.top) / bounds.height) * 100}%`,
        );
      });
    };
    node.addEventListener('pointermove', track);
    return () => {
      node.removeEventListener('pointermove', track);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={page}>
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
          <article className="principle-card" data-reveal data-reveal-delay="0">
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
          <article className="principle-card" data-reveal data-reveal-delay="1">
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
          <article className="principle-card" data-reveal data-reveal-delay="2">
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

      <section className="closing-section container">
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
