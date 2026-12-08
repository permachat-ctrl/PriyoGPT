import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';

export function MessageCopyButton({
  text,
  label = 'Copy message',
  disabled = false,
}: {
  text: string;
  label?: string;
  disabled?: boolean;
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const reset = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(reset.current), []);

  const copy = async () => {
    window.clearTimeout(reset.current);
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
      reset.current = window.setTimeout(() => setStatus('idle'), 2200);
    } catch {
      setStatus('error');
    }
  };

  return (
    <span className="message-copy-control">
      <GlassButton
        variant="quiet"
        className="message-action"
        aria-label={label}
        title={status === 'copied' ? 'Copied' : label}
        disabled={disabled}
        onClick={() => void copy()}
      >
        {status === 'copied' ? (
          <Check size={14} aria-hidden="true" />
        ) : (
          <Copy size={14} aria-hidden="true" />
        )}
        <span>{status === 'copied' ? 'Copied' : 'Copy'}</span>
      </GlassButton>
      <span className={status === 'error' ? 'message-copy-notice' : 'sr-only'} role="status">
        {status === 'copied'
          ? 'Copied to clipboard.'
          : status === 'error'
            ? 'Couldn’t copy. Select the text to copy it.'
            : ''}
      </span>
    </span>
  );
}
