import { AccountError, accountRequest } from './api';
import type { AccountSnapshot, Identity, Usage } from './types';

export class AccountStore {
  private snapshot: AccountSnapshot = {
    status: 'loading',
    error: null,
    user: null,
    csrfToken: null,
    usage: null,
  };
  private listeners = new Set<() => void>();
  private revision = 0;
  private channel: BroadcastChannel | null = null;
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(next: Partial<AccountSnapshot>) {
    this.snapshot = { ...this.snapshot, ...next };
    this.listeners.forEach((listener) => listener());
  }
  start = () => {
    const refresh = () => {
      void this.refresh();
    };
    try {
      this.channel = new BroadcastChannel('priyogpt.account');
      this.channel.onmessage = refresh;
    } catch {
      /* Session restoration also runs when the tab receives focus. */
    }
    window.addEventListener('focus', refresh);
    window.addEventListener('priyogpt:usage-updated', refresh);
    refresh();
    return () => {
      this.revision++;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('priyogpt:usage-updated', refresh);
      this.channel?.close();
      this.channel = null;
    };
  };
  refresh = async () => {
    const revision = ++this.revision;
    try {
      const identity = await accountRequest<Identity>('/auth/session');
      if (revision !== this.revision) return;
      this.update({
        ...identity,
        status: 'ready',
        error: null,
        usage: this.snapshot.user?.id === identity.user?.id ? this.snapshot.usage : null,
      });
      if (identity.user) await this.loadUsage(revision);
    } catch (error) {
      if (revision !== this.revision) return;
      const preserveSignedIn = Boolean(this.snapshot.user);
      this.update({
        status: 'error',
        user: preserveSignedIn ? this.snapshot.user : null,
        csrfToken: preserveSignedIn ? this.snapshot.csrfToken : null,
        usage: preserveSignedIn ? this.snapshot.usage : null,
        error: error instanceof Error ? error.message : 'Account unavailable.',
      });
    }
  };
  private async loadUsage(revision: number) {
    try {
      const usage = await accountRequest<Usage>('/usage');
      if (revision === this.revision) this.update({ usage, error: null });
    } catch (error) {
      if (revision !== this.revision) return;
      if (error instanceof AccountError && error.code === 'AUTH_REQUIRED') {
        this.update({ user: null, csrfToken: null, usage: null });
      } else {
        this.update({ error: 'Usage could not be loaded. Please try again.' });
      }
    }
  }
  authenticate = async (action: 'login' | 'register', username: string, password: string) => {
    ++this.revision;
    const identity = await accountRequest<Identity>('/auth/' + action, { username, password });
    const revision = ++this.revision;
    this.update({ ...identity, status: 'ready', error: null, usage: null });
    this.channel?.postMessage('changed');
    await this.loadUsage(revision);
  };
  logout = async (all = false) => {
    ++this.revision;
    await accountRequest('/auth/' + (all ? 'logout-all' : 'logout'), {}, this.snapshot.csrfToken);
    ++this.revision;
    this.update({ user: null, csrfToken: null, usage: null, status: 'ready', error: null });
    this.channel?.postMessage('changed');
  };
  changePassword = async (currentPassword: string, newPassword: string) => {
    ++this.revision;
    const identity = await accountRequest<Identity>(
      '/auth/password',
      { currentPassword, newPassword },
      this.snapshot.csrfToken,
    );
    ++this.revision;
    this.update({ ...identity, error: null });
    this.channel?.postMessage('changed');
  };
}
