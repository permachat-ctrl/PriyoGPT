import { ArrowLeft } from 'lucide-react';
import { GlassButton } from '../components/ui/GlassButton';
import { Logo } from '../components/ui/Logo';

export function NotFoundPage() {
  return (
    <section className="not-found container">
      <Logo />
      <span className="eyebrow">404 / A SMALL DETOUR</span>
      <h1>
        A little <em>off the page.</em>
      </h1>
      <p>This page doesn’t exist. Let’s find your way back.</p>
      <GlassButton href="/" variant="primary">
        <ArrowLeft size={17} /> Back to PriyoGPT
      </GlassButton>
    </section>
  );
}
