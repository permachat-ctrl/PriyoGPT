import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { AppLink } from './ui/AppLink';
import { GlassButton } from './ui/GlassButton';
import { Logo } from './ui/Logo';
import { ThemeToggle } from './ui/ThemeToggle';

const links = [
  { href: '/', label: 'Home' },
  { href: '/chat', label: 'Chat' },
  { href: '/appearance', label: 'Appearance' },
  { href: '/about', label: 'About' },
];

function Header({ pathname }: { pathname: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const update = () =>
      header.current?.classList.toggle('is-scrolled', window.scrollY > 8);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    const breakpoint = window.matchMedia('(min-width: 761px)');
    const onResize = () => {
      if (breakpoint.matches) setMenuOpen(false);
    };
    window.addEventListener('keydown', close);
    breakpoint.addEventListener('change', onResize);
    return () => {
      window.removeEventListener('keydown', close);
      breakpoint.removeEventListener('change', onResize);
    };
  }, [menuOpen]);

  return (
    <header ref={header} className="site-header">
      <div className="header-inner container">
        <AppLink
          className="brand"
          href="/"
          aria-label="PriyoGPT home"
          onClick={() => setMenuOpen(false)}
        >
          <Logo />
          <span>
            Priyo<span className="brand-light">GPT</span>
            <span className="brand-dot">.</span>
          </span>
        </AppLink>
        <nav className="desktop-nav" aria-label="Main navigation">
          {links.map((link) => (
            <AppLink
              key={link.href}
              href={link.href}
              aria-current={pathname === link.href ? 'page' : undefined}
            >
              {link.label}
            </AppLink>
          ))}
        </nav>
        <div className="header-actions">
          <ThemeToggle />
          <GlassButton href="/chat" variant="primary" className="header-cta">
            Start chatting <ArrowUpRight size={16} />
          </GlassButton>
          <button
            ref={menuButton}
            className="icon-button menu-button"
            type="button"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav id="mobile-navigation" className="mobile-nav container" aria-label="Mobile navigation">
          {links.map((link) => (
            <AppLink
              key={link.href}
              href={link.href}
              aria-current={pathname === link.href ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {link.label}
              <ArrowUpRight size={16} />
            </AppLink>
          ))}
        </nav>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer container">
      <div className="footer-main">
        <AppLink className="brand footer-brand" href="/" aria-label="PriyoGPT home">
          <Logo />
          <span>
            Priyo<span className="brand-light">GPT</span>
            <span className="brand-dot">.</span>
          </span>
        </AppLink>
        <p>A little space for possibility.</p>
      </div>
      <div className="footer-meta">
        <span>
          Created by <AppLink href="/about">Priyojit Sarkar</AppLink>
        </span>
        <span className="footer-separator" aria-hidden="true">
          /
        </span>
        <span>© {new Date().getFullYear()} PriyoGPT</span>
        <AppLink href="/account">Account</AppLink>
      </div>
    </footer>
  );
}

export function Layout({ pathname, children }: { pathname: string; children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Header key={pathname} pathname={pathname} />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <Footer />
    </>
  );
}
