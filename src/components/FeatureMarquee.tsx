import type { LucideIcon } from 'lucide-react';
import {
  Code2,
  Compass,
  Feather,
  Gauge,
  History,
  Keyboard,
  Layers3,
  LockKeyhole,
  SlidersHorizontal,
  Sparkle,
  SunMoon,
  Wind,
} from 'lucide-react';

type MarqueeFeature = {
  tag: string;
  title: string;
  description: string;
  Icon: LucideIcon;
};

const primaryFeatures: readonly MarqueeFeature[] = [
  {
    tag: 'MODEL TIERS',
    title: 'PriyoGPT, Pro & Max',
    description:
      'Switch seamlessly between everyday clarity, advanced coding, and deep frontier reasoning.',
    Icon: Layers3,
  },
  {
    tag: 'LIVE STREAMING',
    title: 'Real-Time Replies',
    description:
      'Watch answers arrive word by word with instant stop and retry controls at your fingertips.',
    Icon: Sparkle,
  },
  {
    tag: 'RICH MARKDOWN',
    title: 'Code, Tables & Prose',
    description: 'Crisp GFM tables, editorial blockquotes, and copy-ready monospace code blocks.',
    Icon: Code2,
  },
  {
    tag: 'GLASS COMPOSER',
    title: 'Thoughtful Input',
    description:
      'Auto-expanding message box with Enter to send, Shift+Enter newlines, and IME support.',
    Icon: Feather,
  },
  {
    tag: 'CHAT HISTORY',
    title: 'Search & Revisit',
    description:
      'Time-grouped conversations saved locally with instant search, inline rename, and safe delete.',
    Icon: History,
  },
  {
    tag: 'STARTER PROMPTS',
    title: 'Beat the Blank Page',
    description: 'Curated one-click conversation starters to spark planning, learning, or writing.',
    Icon: Compass,
  },
];

const craftFeatures: readonly MarqueeFeature[] = [
  {
    tag: 'GLASS STUDIO',
    title: 'Live Glass & Blur',
    description:
      'Tune surface transparency and backdrop softness with instant previews across every route.',
    Icon: SlidersHorizontal,
  },
  {
    tag: 'GOLDEN PALETTE',
    title: 'Light & Dark Modes',
    description:
      'A warm Golden design that follows your system preference or toggles smoothly in one click.',
    Icon: SunMoon,
  },
  {
    tag: 'ASH TRANSITIONS',
    title: 'Fluid Choreography',
    description:
      'Signature 1.32s dissolving ash transitions between pages and chats, with reduced-motion fades.',
    Icon: Wind,
  },
  {
    tag: 'PRIVATE ACCOUNTS',
    title: 'Username-Only Sign-In',
    description:
      'Create an account with just a username and password—no email address or phone number needed.',
    Icon: LockKeyhole,
  },
  {
    tag: 'USAGE & CREDITS',
    title: 'Transparent Metering',
    description:
      'Live credit indicators and server-backed usage breakdowns across every model tier.',
    Icon: Gauge,
  },
  {
    tag: 'ACCESSIBILITY',
    title: 'Keyboard & WCAG 2.2 AA',
    description:
      'Full keyboard navigation, focus containment, skip links, and responsive 320px–1920px layout.',
    Icon: Keyboard,
  },
];

function MarqueeRow({
  items,
  direction,
}: {
  items: readonly MarqueeFeature[];
  direction: 'left' | 'right';
}) {
  const renderCards = (prefix: string) =>
    items.map(({ tag, title, description, Icon }) => (
      <article key={`${prefix}-${tag}`} className="marquee-card glass">
        <div className="marquee-card-top">
          <span className="marquee-card-icon" aria-hidden="true">
            <Icon size={16} strokeWidth={1.7} />
          </span>
          <span className="marquee-card-tag">{tag}</span>
        </div>
        <h3>{title}</h3>
        <p>{description}</p>
      </article>
    ));

  return (
    <div className="marquee-viewport">
      <div className={`marquee-track marquee-track--${direction}`}>
        <div className="marquee-group">{renderCards('primary')}</div>
        <div className="marquee-group" aria-hidden="true">
          {renderCards('clone')}
        </div>
      </div>
    </div>
  );
}

export function FeatureMarquee() {
  return (
    <section className="hero-marquee" aria-labelledby="marquee-heading">
      <div className="hero-marquee-header container">
        <div className="hero-marquee-header-copy">
          <span className="eyebrow">
            <span className="status-dot" /> EVERYTHING INSIDE PRIYOGPT
          </span>
          <h2 id="marquee-heading" className="hero-marquee-title">
            Crafted for <em>thoughtful</em> conversations.
          </h2>
        </div>
        <p className="hero-marquee-sub">
          From multi-tier streaming AI and rich code blocks to tactile glass controls and private
          accounts.
        </p>
      </div>
      <div className="marquee-stack">
        <MarqueeRow items={primaryFeatures} direction="left" />
        <MarqueeRow items={craftFeatures} direction="right" />
      </div>
    </section>
  );
}
