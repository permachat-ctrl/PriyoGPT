import { useEffect, useRef } from 'react';
import { LockKeyhole, X } from 'lucide-react';
import { AuthForm } from '../account/AuthForm';

type Props = {
  open: boolean;
  hasPendingMessage: boolean;
  onClose: () => void;
  onAuthenticated: () => void;
};

export function SignInModal({ open, hasPendingMessage, onClose, onAuthenticated }: Props) {
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const usernameInput = dialog.current?.querySelector<HTMLInputElement>('input[name="username"]');
    requestAnimationFrame(() => usernameInput?.focus());

    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(
        dialog.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('keydown', keydown);
      if (previous?.isConnected) previous.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="signin-modal-layer">
      <button
        type="button"
        className="signin-modal-backdrop"
        aria-label="Close sign-in dialog"
        onClick={onClose}
        tabIndex={-1}
      />
      <div
        ref={dialog}
        className="signin-modal glass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-modal-title"
      >
        <div className="signin-modal-header">
          <span className="eyebrow">
            <LockKeyhole size={13} aria-hidden="true" /> PRIYOGPT ACCOUNT
          </span>
          <button
            type="button"
            className="icon-button signin-modal-close"
            aria-label="Close sign-in dialog"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
        {hasPendingMessage && (
          <p className="signin-modal-pending" role="status">
            Your message is saved in the box and will be sent as soon as you sign in.
          </p>
        )}
        <AuthForm
          idPrefix="chat-modal"
          headingId="signin-modal-title"
          autoFocusUsername
          onSuccess={onAuthenticated}
        />
      </div>
    </div>
  );
}
