import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Code2, Layers3, MessageCircle, Sparkle } from 'lucide-react';
import { useLocation } from '../../lib/navigation';
import '../../styles/model-selector.css';

const choices = [
  {
    value: 'standard',
    name: 'PriyoGPT',
    description: 'Everyday conversations, general questions and daily tasks.',
    tier: 'Everyday',
    level: 1,
    Icon: MessageCircle,
  },
  {
    value: 'pro',
    name: 'PriyoGPT Pro',
    description: 'Advanced programming, technical work and complex reasoning.',
    tier: 'Advanced',
    level: 2,
    Icon: Code2,
  },
  {
    value: 'max',
    name: 'PriyoGPT Max',
    description: 'Most demanding reasoning, extensive analysis and complex tasks.',
    tier: 'Frontier',
    level: 3,
    Icon: Layers3,
  },
] as const;

type Model = (typeof choices)[number]['value'];
type Props = { value: Model; onChange: (value: Model) => void; disabled?: boolean };
type Ripple = { model: Model; x: number; y: number; key: number };

export function ModelSelector(props: Props) {
  const location = useLocation();
  // Only transient menu state resets on navigation or generation; the selected model is controlled.
  return <ModelSelectorControl key={`${location}|${Boolean(props.disabled)}`} {...props} />;
}

function ModelSelectorControl({ value, onChange, disabled = false }: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const search = useRef({ text: '', time: 0 });
  const [open, setOpen] = useState(false);
  const [present, setPresent] = useState(false);
  const [active, setActive] = useState(0);
  const [ripple, setRipple] = useState<Ripple | null>(null);
  const selected = choices.find((choice) => choice.value === value)!;
  const isOpen = open && !disabled;

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    window.clearTimeout(closeTimer.current);
    if (panel.current) closeTimer.current = window.setTimeout(() => setPresent(false), 150);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const show = () => {
    if (disabled) return;
    window.clearTimeout(closeTimer.current);
    search.current = { text: '', time: 0 };
    setActive(choices.findIndex((choice) => choice.value === value));
    setRipple(null);
    setPresent(true);
    setOpen(true);
  };

  const choose = (index: number, event?: MouseEvent<HTMLElement>) => {
    if (!isOpen) return;
    const choice = choices[index];
    if (event) {
      const bounds = event.currentTarget.getBoundingClientRect();
      setRipple({
        model: choice.value,
        x: event.detail ? event.clientX - bounds.left : bounds.width / 2,
        y: event.detail ? event.clientY - bounds.top : bounds.height / 2,
        key: performance.now(),
      });
    }
    if (choice.value !== value) onChange(choice.value);
    close(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    const outside = (event: Event) => {
      if (!(event.target instanceof Node)) return;
      if (!trigger.current?.contains(event.target) && !panel.current?.contains(event.target))
        close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [isOpen, close]);

  useLayoutEffect(() => {
    if (!present || !panel.current) return;
    const popup = panel.current;
    let frame = 0;
    const place = () => {
      frame = 0;
      if (!trigger.current) return;
      const bounds = trigger.current.getBoundingClientRect();
      const viewport = window.visualViewport;
      const leftEdge = (viewport?.offsetLeft || 0) + 12;
      const topEdge = (viewport?.offsetTop || 0) + 12;
      const rightEdge = leftEdge + (viewport?.width || innerWidth) - 24;
      const bottomEdge = topEdge + (viewport?.height || innerHeight) - 24;
      const width = Math.min(352, rightEdge - leftEdge);
      popup.style.width = `${width}px`;
      const height = popup.scrollHeight + popup.offsetHeight - popup.clientHeight;
      const above = Math.max(0, bounds.top - topEdge - 10);
      const below = Math.max(0, bottomEdge - bounds.bottom - 10);
      const side = above >= height || above >= below ? 'top' : 'bottom';
      const available = side === 'top' ? above : below;
      const visibleHeight = Math.min(height, available);
      const left = Math.max(leftEdge, Math.min(bounds.left, rightEdge - width));
      const top = side === 'top' ? bounds.top - 10 - visibleHeight : bounds.bottom + 10;
      popup.style.left = `${left}px`;
      popup.style.top = `${Math.max(topEdge, Math.min(top, bottomEdge - visibleHeight))}px`;
      popup.style.maxHeight = `${available}px`;
      popup.style.setProperty(
        '--model-origin-x',
        `${Math.max(20, Math.min(width - 20, bounds.left + bounds.width / 2 - left))}px`,
      );
      popup.dataset.side = side;
      popup.style.visibility = 'visible';
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    place();
    const observer = new ResizeObserver(schedule);
    observer.observe(popup);
    if (trigger.current) observer.observe(trigger.current);
    window.addEventListener('resize', schedule);
    document.addEventListener('scroll', schedule, true);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      document.removeEventListener('scroll', schedule, true);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
    };
  }, [present]);

  useEffect(() => {
    if (!isOpen) return;
    panel.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [active, isOpen]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') close();
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (!isOpen) show();
      if (event.key === 'Home') setActive(0);
      else if (event.key === 'End') setActive(choices.length - 1);
      else if (isOpen)
        setActive(
          (index) =>
            (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length,
        );
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (isOpen) choose(active);
      else show();
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = performance.now();
      const text =
        now - search.current.time > 700
          ? event.key.toLowerCase()
          : search.current.text + event.key.toLowerCase();
      if (!isOpen) show();
      search.current = { text, time: now };
      const index = choices.findIndex(
        (choice) =>
          choice.name.toLowerCase().startsWith(text) ||
          choice.name
            .replace(/^PriyoGPT\s*/, '')
            .toLowerCase()
            .startsWith(text),
      );
      if (index >= 0) setActive(index);
    }
  };

  return (
    <>
      <span id={`${id}-label`} className="sr-only">
        AI model
      </span>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        className="model-selector-trigger"
        aria-labelledby={`${id}-label ${id}-value`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={present ? `${id}-options` : undefined}
        aria-activedescendant={isOpen ? `${id}-option-${active}` : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? close() : show())}
        onKeyDown={onKeyDown}
      >
        <span className="model-selector-symbol" key={value} aria-hidden="true">
          <selected.Icon size={16} strokeWidth={1.65} />
        </span>
        <span id={`${id}-value`} className="model-selector-value">
          {selected.name}
        </span>
        <ChevronDown className="model-selector-chevron" size={13} aria-hidden="true" />
      </button>
      {present &&
        createPortal(
          <div
            ref={panel}
            className="model-selector-panel"
            data-open={isOpen}
            aria-hidden={!isOpen}
            inert={!isOpen ? true : undefined}
          >
            <div className="model-selector-heading" aria-hidden="true">
              <span className="model-selector-heading-title">
                <Sparkle size={11} strokeWidth={1.8} />
                Choose a model
              </span>
              <span className="model-selector-heading-count">3</span>
            </div>
            <div id={`${id}-options`} role="listbox" aria-label="AI model">
              {choices.map((choice, index) => (
                <div
                  key={choice.value}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={value === choice.value}
                  aria-labelledby={`${id}-name-${index}`}
                  aria-describedby={`${id}-description-${index}`}
                  data-index={index}
                  data-active={active === index}
                  className="model-selector-option"
                  onPointerMove={(event) => {
                    if (event.pointerType === 'mouse') setActive(index);
                  }}
                  onPointerDown={(event) => {
                    if (event.pointerType === 'mouse') event.preventDefault();
                  }}
                  onClick={(event) => choose(index, event)}
                >
                  {ripple?.model === choice.value && (
                    <span
                      key={ripple.key}
                      className="button-ripple model-selector-ripple"
                      aria-hidden="true"
                      style={
                        {
                          '--ripple-x': `${ripple.x}px`,
                          '--ripple-y': `${ripple.y}px`,
                        } as CSSProperties
                      }
                    />
                  )}
                  <span className="model-selector-option-icon" aria-hidden="true">
                    <choice.Icon size={19} strokeWidth={1.6} />
                  </span>
                  <span className="model-selector-copy">
                    <span className="model-selector-name-row">
                      <span id={`${id}-name-${index}`} className="model-selector-name">
                        {choice.name}
                      </span>
                      <span
                        className="model-selector-tier"
                        data-level={choice.level}
                        aria-hidden="true"
                      >
                        <i />
                        <i />
                        <i />
                        {choice.tier}
                      </span>
                    </span>
                    <span id={`${id}-description-${index}`} className="model-selector-description">
                      {choice.description}
                    </span>
                  </span>
                  <span className="model-selector-check" aria-hidden="true">
                    <Check size={13} strokeWidth={2.4} />
                  </span>
                </div>
              ))}
            </div>
            <div className="model-selector-foot" aria-hidden="true">
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd> browse
              </span>
              <span>
                <kbd>↵</kbd> select
              </span>
              <span>
                <kbd>esc</kbd> close
              </span>
            </div>
          </div>,
          document.getElementById('root')!,
        )}
    </>
  );
}
