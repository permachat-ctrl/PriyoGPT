import { memo, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { ModelSelector } from './ModelSelector';
import { MAX_MESSAGE_LENGTH } from '../../chat/types';

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  generating: boolean;
  configured: boolean;
  model: 'standard' | 'pro' | 'max';
  onModelChange: (model: 'standard' | 'pro' | 'max') => void;
};

export const ChatComposer = memo(function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  generating,
  configured,
  model,
  onModelChange,
}: Props) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const measurement = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const resizeRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const element = textarea.current;
    const mirror = measurement.current;
    if (!element || !mirror) return;

    let minHeight = 36;
    let maxHeight = 240;
    const updateLimits = () => {
      const styles = getComputedStyle(element);
      minHeight = parseFloat(styles.minHeight) || 36;
      maxHeight = parseFloat(styles.maxHeight) || 240;
    };

    // Measure separately so resizing never collapses the focused textarea or resets its scroll.
    const resize = () => {
      const height = Math.min(maxHeight, Math.max(minHeight, mirror.scrollHeight));
      // Growing should land immediately; only a shrink eases back down. Animating
      // growth leaves the visible box behind the text for a frame or two.
      if (height > element.offsetHeight) element.style.transition = 'none';
      else element.style.removeProperty('transition');
      element.style.height = `${height}px`;
    };
    const onViewportResize = () => {
      updateLimits();
      resize();
    };
    updateLimits();
    resizeRef.current = resize;
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mirror);
    window.addEventListener('resize', onViewportResize);
    window.visualViewport?.addEventListener('resize', onViewportResize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', onViewportResize);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
      resizeRef.current = () => {};
    };
  }, []);
  // Runs in the same commit as the new value, ahead of the observer callback.
  useLayoutEffect(() => {
    resizeRef.current();
  }, [value]);

  const send = () => {
    if (!value.trim() || generating) return;
    onSend();
    textarea.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      !composing.current &&
      event.keyCode !== 229
    ) {
      event.preventDefault();
      send();
    }
  };

  return (
    <div className="composer-region">
      <form
        className="chat-composer glass"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <label className="sr-only" htmlFor="chat-message">
          Message PriyoGPT
        </label>
        <div className="composer-input-wrap">
          <div ref={measurement} className="composer-input-measure" aria-hidden="true">
            {value + '\u200b'}
          </div>
          <textarea
            id="chat-message"
            ref={textarea}
            rows={1}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder="Message PriyoGPT…"
            aria-describedby="composer-hint connection-note"
          />
        </div>
        <div className="composer-actions">
          <div className="composer-tools">
            <ModelSelector value={model} disabled={generating} onChange={onModelChange} />
          </div>
          <span id="composer-hint" className="keyboard-hint">
            <span>
              <kbd>Enter</kbd> to send
            </span>
            <span className="keyboard-hint-divider" aria-hidden="true">
              ·
            </span>
            <span>
              <kbd>Shift + Enter</kbd> for a new line
            </span>
          </span>
          <GlassButton
            className="send-button"
            variant="primary"
            type={generating ? 'button' : 'submit'}
            onClick={
              generating
                ? (event) => {
                    // Stopping turns this same control back into a submit button.
                    event.preventDefault();
                    onStop();
                  }
                : undefined
            }
            disabled={!generating && !value.trim()}
            data-state={generating ? 'stop' : value.trim() ? 'ready' : 'empty'}
            aria-label={generating ? 'Stop response' : 'Send message'}
            title={generating ? 'Stop response' : 'Send message'}
          >
            <span className="send-button-icons" aria-hidden="true">
              <ArrowUp className="send-button-arrow" size={21} strokeWidth={1.8} />
              <Square className="send-button-stop" size={14} fill="currentColor" />
            </span>
          </GlassButton>
        </div>
        {value.length > MAX_MESSAGE_LENGTH - 1000 && (
          <span className="character-count" role="status">
            {value.length.toLocaleString()} / {MAX_MESSAGE_LENGTH.toLocaleString()} characters
          </span>
        )}
      </form>
      <p id="connection-note" className="composer-footnote">
        {configured
          ? 'AI responses can be inaccurate. Take a moment to check what matters.'
          : 'Development preview · No AI model is connected. Messages stay in this browser.'}
      </p>
    </div>
  );
});
