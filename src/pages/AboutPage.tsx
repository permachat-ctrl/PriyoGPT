import { useRef } from 'react';
import { ArrowUpRight, Feather, Fingerprint, Heart } from 'lucide-react';
import { GlassButton } from '../components/ui/GlassButton';
import { Logo } from '../components/ui/Logo';
import { useReveal } from '../lib/useReveal';

export function AboutPage() {
  const page = useRef<HTMLDivElement>(null);
  useReveal(page);
  return (
    <div ref={page} className="about-page container">
      <section className="about-intro">
        <div className="about-copy">
          <span className="eyebrow">THE IDEA BEHIND THE SPACE</span>
          <h1>
            Thoughtful by design.
            <br />
            <em>Personal by nature.</em>
          </h1>
          <p className="about-lead">
            AI conversations can feel a little softer.
            <br />A little more considered. A little more like you.
          </p>
          <p>
            That’s the spirit behind PriyoGPT — a conversational AI website with a simple design
            philosophy: make room for your questions, bring care to the details, and keep the person
            at the center of every conversation.
          </p>
          <GlassButton href="/chat" variant="glass">
            Find your conversation space <ArrowUpRight size={17} />
          </GlassButton>
        </div>
        <div className="creator-card">
          <div className="creator-card-art">
            <div className="creator-orbit" />
            <Logo />
            <span className="creator-card-caption">BUILT WITH INTENTION</span>
          </div>
          <div className="creator-card-info">
            <span className="creator-avatar creator-avatar-large">PS</span>
            <div>
              <span className="eyebrow">THE CREATOR</span>
              <h2>Priyojit Sarkar</h2>
              <p>The person behind PriyoGPT.</p>
            </div>
            <Heart size={19} strokeWidth={1.4} />
          </div>
        </div>
      </section>
      <section className="about-principles" aria-labelledby="about-values">
        <div className="section-heading">
          <div>
            <span className="eyebrow">A FEW THINGS WE BELIEVE IN</span>
            <h2 id="about-values">
              Care is in <em>the details.</em>
            </h2>
          </div>
        </div>
        <div className="value-grid">
          <article data-reveal data-reveal-delay="0">
            <Feather size={25} strokeWidth={1.4} />
            <h3>Clarity over clutter.</h3>
            <p>
              Give every element a purpose, every thought a little room, and every page a natural
              rhythm.
            </p>
          </article>
          <article data-reveal data-reveal-delay="1">
            <Fingerprint size={25} strokeWidth={1.4} />
            <h3>A personal point of view.</h3>
            <p>
              Thoughtful color, tactile materials, and small details that give this space its own
              character.
            </p>
          </article>
          <article data-reveal data-reveal-delay="2">
            <Heart size={25} strokeWidth={1.4} />
            <h3>Consideration, always.</h3>
            <p>
              Readable type, keyboard-friendly controls, and respect for the way you prefer to move
              through a page.
            </p>
          </article>
        </div>
      </section>
      <div className="about-signoff">
        <Logo />
        <p>
          A little space for possibility.
          <br />
          <em>Made with care, by Priyojit.</em>
        </p>
        <GlassButton href="/" variant="quiet">
          Back to the beginning <ArrowUpRight size={16} />
        </GlassButton>
      </div>
    </div>
  );
}
