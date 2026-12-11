import { memo, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowUpRight,
  Code2,
  Compass,
  Feather,
  Gauge,
  History,
  Keyboard,
  Layers3,
  LockKeyhole,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkle,
  SunMoon,
  Wind,
} from 'lucide-react';
import { AppLink } from './ui/AppLink';

type MarqueeFeature = {
  tag: string;
  title: string;
  description: string;
  href: string;
  actionLabel: string;
  Icon: LucideIcon;
};

type FilterMode = 'all' | 'chat' | 'craft';

const primaryFeatures: readonly MarqueeFeature[] = [
  {
    tag: 'MODEL TIERS',
    title: 'PriyoGPT, Pro & Max',
    description:
      'Switch seamlessly between everyday clarity, advanced coding, and deep frontier reasoning.',
    href: '/chat',
    actionLabel: 'Open workspace',
    Icon: Layers3,
  },
  {
    tag: 'LIVE STREAMING',
    title: 'Real-Time Replies',
    description:
      'Watch answers arrive word by word with instant stop and retry controls at your fingertips.',
    href: '/chat',
    actionLabel: 'Start chatting',
    Icon: Sparkle,
  },
  {
    tag: 'RICH MARKDOWN',
    title: 'Code, Tables & Prose',
    description: 'Crisp GFM tables, editorial blockquotes, and copy-ready monospace code blocks.',
    href: '/chat',
    actionLabel: 'Try markdown',
    Icon: Code2,
  },
  {
    tag: 'GLASS COMPOSER',
    title: 'Thoughtful Input',
    description:
      'Auto-expanding message box with Enter to send, Shift+Enter newlines, and IME support.',
    href: '/chat',
    actionLabel: 'Open composer',
    Icon: Feather,
  },
  {
    tag: 'CHAT HISTORY',
    title: 'Search & Revisit',
    description:
      'Time-grouped conversations saved locally with instant search, inline rename, and safe delete.',
    href: '/chat',
    actionLabel: 'View history',
    Icon: History,
  },
  {
    tag: 'STARTER PROMPTS',
    title: 'Beat the Blank Page',
    description: 'Curated one-click conversation starters to spark planning, learning, or writing.',
    href: '/chat',
    actionLabel: 'Explore prompts',
    Icon: Compass,
  },
];

const craftFeatures: readonly MarqueeFeature[] = [
  {
    tag: 'GLASS STUDIO',
    title: 'Live Glass & Blur',
    description:
      'Tune surface transparency and backdrop softness with instant previews across every route.',
    href: '/appearance',
    actionLabel: 'Tune glass',
    Icon: SlidersHorizontal,
  },
  {
    tag: 'GOLDEN PALETTE',
    title: 'Light & Dark Modes',
    description:
      'A warm Golden design that follows your system preference or toggles smoothly in one click.',
    href: '/appearance',
    actionLabel: 'Adjust theme',
    Icon: SunMoon,
  },
  {
    tag: 'ASH TRANSITIONS',
    title: 'Fluid Choreography',
    description:
      'Signature dissolving ash transitions between pages and chats, with reduced-motion fades.',
    href: '/about',
    actionLabel: 'Read the story',
    Icon: Wind,
  },
  {
    tag: 'PRIVATE ACCOUNTS',
    title: 'Username-Only Sign-In',
    description:
      'Create an account with just a username and password—no email address or phone number needed.',
    href: '/account',
    actionLabel: 'Open account',
    Icon: LockKeyhole,
  },
  {
    tag: 'USAGE & CREDITS',
    title: 'Transparent Metering',
    description:
      'Live credit indicators and server-backed usage breakdowns across every model tier.',
    href: '/account',
    actionLabel: 'Check usage',
    Icon: Gauge,
  },
  {
    tag: 'ACCESSIBILITY',
    title: 'Keyboard & WCAG 2.2 AA',
    description:
      'Full keyboard navigation, focus containment, skip links, and responsive 320px–1920px layout.',
    href: '/appearance',
    actionLabel: 'Motion settings',
    Icon: Keyboard,
  },
];

let marqueeGlowFrame = 0;

function updateCardGlow(event: PointerEvent<HTMLElement>) {
  if (
    event.pointerType !== 'mouse' ||
    document.documentElement.dataset.motion === 'reduced' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return;
  const card = event.currentTarget;
  const { clientX, clientY } = event;
  cancelAnimationFrame(marqueeGlowFrame);
  marqueeGlowFrame = requestAnimationFrame(() => {
    const bounds = card.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    card.style.setProperty('--mx', `${((clientX - bounds.left) / bounds.width) * 100}%`);
    card.style.setProperty('--my', `${((clientY - bounds.top) / bounds.height) * 100}%`);
  });
}

const MarqueeCard = memo(function MarqueeCard({
  feature,
  showLink = false,
}: {
  feature: MarqueeFeature;
  showLink?: boolean;
}) {
  const { tag, title, description, href, actionLabel, Icon } = feature;
  return (
    <article className="marquee-card glass" onPointerMove={updateCardGlow}>
      <div className="marquee-card-top">
        <span className="marquee-card-icon" aria-hidden="true">
          <Icon size={16} strokeWidth={1.7} />
        </span>
        <span className="marquee-card-tag">{tag}</span>
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {showLink && (
        <AppLink href={href} className="text-link marquee-card-link">
          {actionLabel} <ArrowUpRight size={14} />
        </AppLink>
      )}
    </article>
  );
});

const MarqueeRow = memo(function MarqueeRow({
  items,
  direction,
}: {
  items: readonly MarqueeFeature[];
  direction: 'left' | 'right';
}) {
  const renderCards = (prefix: string) =>
    items.map((feature) => <MarqueeCard key={`${prefix}-${feature.tag}`} feature={feature} />);

  return (
    <div className="marquee-viewport">
      <div className={`marquee-scroll-offset marquee-scroll-offset--${direction}`}>
        <div className={`marquee-track marquee-track--${direction}`}>
          <div className="marquee-group">{renderCards('primary')}</div>
          <div className="marquee-group" aria-hidden="true">
            {renderCards('clone')}
          </div>
        </div>
      </div>
    </div>
  );
});

export function FeatureMarquee() {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [paused, setPaused] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const filteredItems = filter === 'chat' ? primaryFeatures : craftFeatures;

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        node.dataset.offscreen = entry.isIntersecting ? 'false' : 'true';
      },
      { rootMargin: '120px 0px' },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(marqueeGlowFrame);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      className={`hero-marquee ${paused ? 'is-paused' : ''}`}
      aria-labelledby="marquee-heading"
    >
      <div className="hero-marquee-header container">
        <div className="hero-marquee-header-copy">
          <span className="eyebrow">
            <span className="status-dot" /> EVERYTHING INSIDE PRIYOGPT
          </span>
          <h2 id="marquee-heading" className="hero-marquee-title">
            Crafted for <em>thoughtful</em> conversations.
          </h2>
        </div>
        <div className="hero-marquee-controls">
          <div className="marquee-filter-group glass" role="group" aria-label="Filter features">
            <button
              type="button"
              className="marquee-filter-btn"
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              All 12
            </button>
            <button
              type="button"
              className="marquee-filter-btn"
              aria-pressed={filter === 'chat'}
              onClick={() => setFilter('chat')}
            >
              Chat &amp; AI
            </button>
            <button
              type="button"
              className="marquee-filter-btn"
              aria-pressed={filter === 'craft'}
              onClick={() => setFilter('craft')}
            >
              Design &amp; Privacy
            </button>
          </div>
          {filter === 'all' && (
            <button
              type="button"
              className="marquee-pause-btn glass"
              aria-pressed={paused}
              aria-label={paused ? 'Resume feature marquee' : 'Pause feature marquee'}
              onClick={() => setPaused((current) => !current)}
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
              <span>{paused ? 'Play' : 'Pause'}</span>
            </button>
          )}
        </div>
      </div>

      {filter === 'all' ? (
        <div className="marquee-stack">
          <MarqueeRow items={primaryFeatures} direction="left" />
          <MarqueeRow items={craftFeatures} direction="right" />
        </div>
      ) : (
        <div className="marquee-filtered-grid container">
          {filteredItems.map((feature) => (
            <MarqueeCard key={feature.tag} feature={feature} showLink />
          ))}
        </div>
      )}
    </section>
  );
}
