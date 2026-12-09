import { useRef, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAccount } from '../../account/context';
import { GlassButton } from '../ui/GlassButton';

type Props = {
  idPrefix?: string;
  headingId?: string;
  autoFocusUsername?: boolean;
  onSuccess?: () => void;
};

export function AuthForm({
  idPrefix = 'account',
  headingId,
  autoFocusUsername = false,
  onSuccess,
}: Props) {
  const { authenticate } = useAccount();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  const usernameId = `${idPrefix}-username`;
  const usernameHelpId = `${idPrefix}-username-help`;
  const passwordId = `${idPrefix}-password`;
  const passwordHelpId = `${idPrefix}-password-help`;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await authenticate(mode, String(data.get('username')), String(data.get('password')));
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      const field = form.elements.namedItem('password') as HTMLInputElement | null;
      if (field) field.value = '';
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <div className="account-tabs" aria-label="Account action">
        <GlassButton
          aria-pressed={mode === 'login'}
          onClick={() => {
            setMode('login');
            setError('');
          }}
          disabled={busy}
        >
          Sign in
        </GlassButton>
        <GlassButton
          aria-pressed={mode === 'register'}
          onClick={() => {
            setMode('register');
            setError('');
          }}
          disabled={busy}
        >
          Create account
        </GlassButton>
      </div>
      <h2 id={headingId}>{mode === 'login' ? 'Welcome back.' : 'Your space starts here.'}</h2>
      <p>Just a username and password. No email or phone number.</p>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy} className="account-fields">
          <label htmlFor={usernameId}>Username</label>
          <input
            id={usernameId}
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={autoFocusUsername}
            minLength={3}
            maxLength={32}
            pattern="[A-Za-z0-9_]{3,32}"
            required
            aria-describedby={usernameHelpId}
          />
          <p id={usernameHelpId}>
            3–32 letters, numbers or underscores. Usernames are unique, regardless of letter case.
          </p>
          <label htmlFor={passwordId}>Password</label>
          <input
            key={mode}
            id={passwordId}
            name="password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={8}
            maxLength={128}
            required
            aria-describedby={passwordHelpId}
          />
          <p id={passwordHelpId}>Use 8–128 characters. A long passphrase works well.</p>
          <GlassButton type="submit" variant="primary">
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in to PriyoGPT' : 'Create my account'}{' '}
            <ArrowRight size={16} />
          </GlassButton>
        </fieldset>
        {error && (
          <p className="account-notice" role="alert">
            {error}
          </p>
        )}
      </form>
    </>
  );
}
