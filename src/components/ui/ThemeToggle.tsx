import { Moon, Sun } from 'lucide-react';
import { useAppearance } from '../../state/appearance-context';
import { GlassButton } from './GlassButton';

export function ThemeToggle() {
  const { resolvedTheme, updateAppearance } = useAppearance();
  const nextTheme = resolvedTheme === 'light' ? 'dark' : 'light';
  const label = `Switch to ${nextTheme} mode`;

  return (
    <GlassButton
      className="theme-toggle"
      data-mode={resolvedTheme}
      aria-label={label}
      title={label}
      onClick={() => updateAppearance({ theme: nextTheme })}
    >
      <span className="theme-toggle-icons" aria-hidden="true">
        <Sun className="theme-toggle-icon theme-toggle-sun" size={18} strokeWidth={1.6} />
        <Moon className="theme-toggle-icon theme-toggle-moon" size={18} strokeWidth={1.6} />
      </span>
    </GlassButton>
  );
}
