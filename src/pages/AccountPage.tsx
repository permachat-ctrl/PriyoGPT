import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, LockKeyhole, RefreshCw, UserRound } from 'lucide-react';
import { useAccount } from '../account/context';
import { accountRequest } from '../account/api';
import type { UsageRecord } from '../account/types';
import { GlassButton } from '../components/ui/GlassButton';
import { UsageIndicator } from '../components/account/UsageIndicator';
import { formatCredits } from '../account/format';

const publicModels = { standard: 'PriyoGPT', pro: 'PriyoGPT Pro', max: 'PriyoGPT Max' };

function SignIn() {
  const { authenticate } = useAccount();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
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
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      const field = form.elements.namedItem('password') as HTMLInputElement;
      field.value = '';
      submitting.current = false;
      setBusy(false);
    }
  };
  return (
    <section className="account-card glass" aria-label="Account access">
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
      <h2>{mode === 'login' ? 'Welcome back.' : 'Your space starts here.'}</h2>
      <p>Just a username and password. No email or phone number.</p>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy} className="account-fields">
          <label htmlFor="username">Username</label>
          <input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            minLength={3}
            maxLength={32}
            pattern="[A-Za-z0-9_]{3,32}"
            required
            aria-describedby="username-help"
          />
          <p id="username-help">
            3–32 letters, numbers or underscores. Usernames are unique, regardless of letter case.
          </p>
          <label htmlFor="password">Password</label>
          <input
            key={mode}
            id="password"
            name="password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={8}
            maxLength={128}
            required
            aria-describedby="password-help"
          />
          <p id="password-help">Use 8–128 characters. A long passphrase works well.</p>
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
    </section>
  );
}

function Security() {
  const { logout, changePassword } = useAccount();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(false);
  const run = async (action: () => Promise<void>, success = '') => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(success);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(async () => {
      try {
        await changePassword(String(data.get('currentPassword')), String(data.get('newPassword')));
      } finally {
        form.reset();
      }
    }, 'Password updated. Other sessions have been signed out.');
  };
  return (
    <section className="account-card glass" aria-labelledby="security-heading">
      <span className="eyebrow">
        <LockKeyhole size={14} /> YOUR ACCOUNT
      </span>
      <h2 id="security-heading">A little peace of mind.</h2>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy} className="account-fields">
          <legend className="sr-only">Change password</legend>
          <label htmlFor="current-password">Current password</label>
          <input
            id="current-password"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            minLength={8}
            maxLength={128}
            required
          />
          <label htmlFor="new-password">New password</label>
          <input
            id="new-password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            aria-describedby="new-password-help"
          />
          <p id="new-password-help">
            8–128 characters. Changing your password signs out your other sessions.
          </p>
          <GlassButton type="submit">Update password</GlassButton>
        </fieldset>
      </form>
      <div className="account-actions">
        <GlassButton disabled={busy} onClick={() => void run(() => logout())}>
          Sign out
        </GlassButton>
        <GlassButton disabled={busy} variant="quiet" onClick={() => void run(() => logout(true))}>
          Sign out everywhere
        </GlassButton>
      </div>
      {notice && (
        <p className="account-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="account-notice" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function UsageHistory() {
  const [records, setRecords] = useState<UsageRecord[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    accountRequest<{ requests: UsageRecord[] }>('/usage/history')
      .then((result) => {
        if (active) setRecords(result.requests);
      })
      .catch(() => {
        if (active)
          setError('Usage history could not be loaded. Reopen these details to try again.');
      });
    return () => {
      active = false;
    };
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!records) return <p role="status">Loading usage history…</p>;
  if (!records.length) return <p>No AI usage yet.</p>;
  return (
    <ol className="usage-history">
      {records.map((record) => (
        <li key={record.id}>
          <span>
            {publicModels[record.model]} · {record.state}
          </span>
          <span>{formatCredits(record.consumed)} credits</span>
          <time dateTime={record.createdAt}>{new Date(record.createdAt).toLocaleString()}</time>
        </li>
      ))}
    </ol>
  );
}

export function AccountPage() {
  const { user, status, error, usage, refresh } = useAccount();
  const [historyOpen, setHistoryOpen] = useState(false);
  return (
    <div className="account-page container">
      <div className="page-heading">
        <span className="eyebrow">
          <UserRound size={13} /> A SPACE OF YOUR OWN
        </span>
        <h1>
          Your <em>account.</em>
        </h1>
        <p>
          {user ? (
            <>
              Signed in as <strong>{user.username}</strong>.
            </>
          ) : (
            'A calm place to manage your account and AI usage.'
          )}
        </p>
      </div>
      {status === 'loading' ? (
        <p role="status">Restoring your session…</p>
      ) : (
        <>
          {error && (
            <div className="account-notice" role="alert">
              <p>{error}</p>
              <GlassButton onClick={() => void refresh()}>
                <RefreshCw size={14} /> Try again
              </GlassButton>
            </div>
          )}
          <div className="account-layout">
            {user ? <Security key={user.id} /> : <SignIn />}
            <section className="account-card glass" aria-labelledby="usage-heading">
              <span className="eyebrow">ROOM FOR POSSIBILITY</span>
              <h2 id="usage-heading">Your AI usage.</h2>
              {user && usage ? (
                <>
                  <UsageIndicator usage={usage} />
                  <dl className="usage-details">
                    <div>
                      <dt>Allocated</dt>
                      <dd>{formatCredits(usage.allocated)} credits</dd>
                    </div>
                    <div>
                      <dt>Consumed</dt>
                      <dd>{formatCredits(usage.consumed)} credits</dd>
                    </div>
                    <div>
                      <dt>Reserved</dt>
                      <dd>{formatCredits(usage.reserved)} credits</dd>
                    </div>
                    <div>
                      <dt>Today</dt>
                      <dd>
                        {formatCredits(usage.dailyConsumption)} / {formatCredits(usage.dailyLimit)}
                      </dd>
                    </div>
                    <div>
                      <dt>This month</dt>
                      <dd>
                        {formatCredits(usage.monthlyConsumption)} /{' '}
                        {formatCredits(usage.monthlyLimit)}
                      </dd>
                    </div>
                    {Object.entries(usage.perModel).map(([model, consumed]) => (
                      <div key={model}>
                        <dt>{publicModels[model as keyof typeof publicModels]}</dt>
                        <dd>{formatCredits(consumed)} credits</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="account-caption">
                    Daily and monthly limits use {usage.periodTimezone}. Credits are allocated
                    manually by an admin and do not automatically refill. These are temporary
                    testing limits.
                  </p>
                  <GlassButton
                    variant="quiet"
                    aria-expanded={historyOpen}
                    aria-controls="usage-history"
                    onClick={() => setHistoryOpen(!historyOpen)}
                  >
                    {historyOpen ? 'Hide' : 'View'} usage history
                  </GlassButton>
                  <div id="usage-history">{historyOpen && <UsageHistory key={user.id} />}</div>
                </>
              ) : (
                <p>
                  {user
                    ? 'Loading your usage…'
                    : 'Sign in to view your available credits, limits and usage history.'}
                </p>
              )}
              <div className="account-preview-note">
                <p>
                  Chat sends requests through your account. Gateway or configuration errors appear
                  in the conversation, where you can retry. Older unsent browser drafts are not
                  uploaded automatically.
                </p>
                <GlassButton href="/chat" variant="quiet">
                  Open chat <ArrowRight size={15} />
                </GlassButton>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
