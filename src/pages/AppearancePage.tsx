import { useState } from 'react';
import { ArrowRight, CheckCheck, RotateCcw, SlidersHorizontal, Sparkle } from 'lucide-react';
import { GlassBloom } from '../components/GlassBloom';
import { GlassButton } from '../components/ui/GlassButton';
import { GlassSlider } from '../components/ui/GlassSlider';
import { Toggle } from '../components/ui/Toggle';
import { Logo } from '../components/ui/Logo';
import { useAppearance } from '../state/appearance-context';
import { goldenPalette } from '../lib/preferences';

export function AppearancePage() {
  const { appearance, saved, updateAppearance, resetAppearance } = useAppearance();
  const [announcement, setAnnouncement] = useState('');
  return (
    <div className="appearance-page container">
      <div className="page-heading">
        <span className="eyebrow">
          <SlidersHorizontal size={13} /> A LITTLE MORE PERSONAL
        </span>
        <h1>
          Make yourself <em>at home.</em>
        </h1>
        <p>Small details. A different feeling. Find what feels like you.</p>
      </div>
      <div className="appearance-layout">
        <div className="appearance-preview-column">
          <div className="appearance-preview">
            <div className="preview-topline">
              <span>
                <span className="status-dot" /> YOUR LIVE PREVIEW
              </span>
              <span className="preview-palette-label">
                Signature palette · <strong>{goldenPalette.name}</strong>
              </span>
            </div>
            <GlassBloom />
            <div className="preview-glass-card glass">
              <Logo />
              <span className="eyebrow">A FRESH PERSPECTIVE</span>
              <h2>
                A little less noise.
                <br />
                <em>A little more you.</em>
              </h2>
              <p>A calm space. Shaped around your style.</p>
              <GlassButton href="/" variant="primary">
                Feel the difference <ArrowRight size={17} />
              </GlassButton>
            </div>
            <div className="preview-bottomline">
              <Sparkle size={14} />
              <span>{goldenPalette.description}</span>
              <span className="preview-dots">
                <i />
                <i />
                <i />
              </span>
            </div>
          </div>
          <p className="preview-footnote">
            Your changes flow through the whole website. {goldenPalette.name} is our signature
            palette — more themes coming soon.
          </p>
        </div>

        <section className="appearance-controls" aria-label="Appearance preferences">
          <div className="control-section">
            <h2>
              <span className="control-number">01</span> A touch of glass
            </h2>
            <GlassSlider
              label="Transparency"
              description="Let a little more of the world shine through."
              value={appearance.glass}
              onChange={(glass) => updateAppearance({ glass })}
              startLabel="Frosted"
              endLabel="Clear"
            />
            <GlassSlider
              label="Softness"
              description="Set the blur and atmosphere behind the glass."
              value={appearance.softness}
              onChange={(softness) => updateAppearance({ softness })}
              startLabel="Crisp"
              endLabel="Dreamy"
            />
          </div>
          <div className="control-section motion-section">
            <h2>
              <span className="control-number">02</span> Set your pace
            </h2>
            <Toggle
              label="Less motion"
              description="Keep the experience still and unhurried."
              checked={appearance.reducedMotion}
              onChange={(reducedMotion) => {
                updateAppearance({ reducedMotion });
                setAnnouncement(
                  reducedMotion
                    ? 'Reduced motion enabled.'
                    : 'Standard motion enabled. Your device preference is always respected.',
                );
              }}
            />
            <p className="motion-note">
              Your device’s reduced motion preference is always respected.
            </p>
          </div>
          <div className="preferences-footer">
            <span className={`saved-state ${saved ? '' : 'is-unsaved'}`} role="status">
              <CheckCheck size={15} />
              {saved
                ? 'Saved on this device'
                : 'Applied for this visit. Device storage unavailable.'}
            </span>
            <GlassButton
              variant="quiet"
              className="reset-button"
              onClick={() => {
                resetAppearance();
                setAnnouncement(
                  'Appearance reset to the default glass, motion and device mode settings. Golden remains your design theme.',
                );
              }}
            >
              <RotateCcw size={14} /> Reset
            </GlassButton>
          </div>
          <p className="preferences-privacy">
            Just your appearance preferences, stored in this browser.
          </p>
          <p className="sr-only" role="status" aria-live="polite">
            {announcement}
          </p>
        </section>
      </div>
    </div>
  );
}
