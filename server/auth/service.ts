import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Config } from '../config.ts';
import type { Database } from '../db/database.ts';
import { ApiError, unauthorized } from '../errors.ts';
import { hashPassword, verifyPassword } from './passwords.ts';

export type User = { id: string; username: string; role: 'user' | 'admin'; created_at: number };
type UserRecord = User & { password_hash: string };
type Session = {
  token_hash: string;
  csrf_token: string;
  expires_at: number;
  last_seen_at: number;
  user_id: string;
};
export type Principal = { user: User; session: Session };
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export function normalizeUsername(username: string) {
  const display = username.trim();
  if (!/^[A-Za-z0-9_]{3,32}$/.test(display))
    throw new ApiError(400, 'INVALID_USERNAME', 'Use 3 to 32 letters, numbers or underscores.');
  return { display, canonical: display.toLowerCase() };
}

export function publicUser(user: User) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: new Date(user.created_at).toISOString(),
  };
}

export class AuthService {
  private db: Database;
  private config: Config;
  private now: () => number;
  constructor(db: Database, config: Config, now: () => number) {
    this.db = db;
    this.config = config;
    this.now = now;
  }

  async register(username: string, password: string) {
    if (!this.config.registrationEnabled)
      throw new ApiError(403, 'REGISTRATION_CLOSED', 'Account registration is currently closed.');
    const name = normalizeUsername(username);
    const passwordHash = await hashPassword(password);
    return this.db.transaction(async () => {
      if (await this.db.get('SELECT id FROM users WHERE canonical_username=?', name.canonical))
        throw new ApiError(409, 'USERNAME_UNAVAILABLE', 'That username is unavailable.');
      const user: User = {
        id: randomUUID(),
        username: name.display,
        role: 'user',
        created_at: this.now(),
      };
      await this.db.run(
        'INSERT INTO users(id,username,canonical_username,password_hash,created_at) VALUES(?,?,?,?,?)',
        user.id,
        user.username,
        name.canonical,
        passwordHash,
        user.created_at,
      );
      await this.db.run(
        'INSERT INTO wallets(user_id,allocated) VALUES(?,?)',
        user.id,
        this.config.initialCredits,
      );
      if (this.config.initialCredits > 0)
        await this.db.run(
          'INSERT INTO allocations(id,user_id,amount,reason,idempotency_key,created_at) VALUES(?,?,?,?,?,?)',
          randomUUID(),
          user.id,
          this.config.initialCredits,
          'Initial testing allocation',
          'initial:' + user.id,
          this.now(),
        );
      return user;
    });
  }

  async login(username: string, password: string) {
    const name = normalizeUsername(username);
    const user = await this.db.get<UserRecord>(
      'SELECT * FROM users WHERE canonical_username=?',
      name.canonical,
    );
    if (!(await verifyPassword(password, user?.password_hash)) || !user)
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'The username or password is incorrect.');
    return user;
  }

  async createSession(user: User, previousToken?: string) {
    const token = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    const now = this.now();
    await this.db.transaction(async () => {
      // A password may have changed while an asynchronous login hash was running.
      if (
        'password_hash' in user &&
        (
          await this.db.get<{ password_hash: string }>(
            'SELECT password_hash FROM users WHERE id=?',
            user.id,
          )
        )?.password_hash !== user.password_hash
      )
        throw unauthorized();
      if (previousToken)
        await this.db.run('DELETE FROM sessions WHERE token_hash=?', digest(previousToken));
      await this.db.run(
        'DELETE FROM sessions WHERE expires_at<=? OR last_seen_at<=?',
        now,
        now - this.config.sessionIdleMs,
      );
      await this.db.run(
        'INSERT INTO sessions(token_hash,user_id,csrf_token,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?)',
        digest(token),
        user.id,
        csrfToken,
        now,
        now + this.config.sessionLifetimeMs,
        now,
      );
      // Limit retained sessions without making new devices replace every existing session.
      await this.db.run(
        'DELETE FROM sessions WHERE user_id=? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id=? ORDER BY created_at DESC, rowid DESC LIMIT 10)',
        user.id,
        user.id,
      );
    });
    return { token, csrfToken, user: publicUser(user) };
  }

  async authenticate(token?: string): Promise<Principal> {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw unauthorized();
    const session = await this.db.get<Session>(
      'SELECT * FROM sessions WHERE token_hash=?',
      digest(token),
    );
    const now = this.now();
    if (
      !session ||
      session.expires_at <= now ||
      session.last_seen_at + this.config.sessionIdleMs <= now
    ) {
      if (session) await this.db.run('DELETE FROM sessions WHERE token_hash=?', session.token_hash);
      throw unauthorized();
    }
    const user = await this.db.get<User>(
      'SELECT id,username,role,created_at FROM users WHERE id=?',
      session.user_id,
    );
    if (!user) throw unauthorized();
    await this.db.run(
      'UPDATE sessions SET last_seen_at=? WHERE token_hash=?',
      now,
      session.token_hash,
    );
    return { user, session };
  }

  csrf(principal: Principal, supplied: unknown) {
    if (
      typeof supplied !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(supplied) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(principal.session.csrf_token))
    )
      throw new ApiError(403, 'INVALID_CSRF', 'Please refresh the page and try again.');
  }

  async logout(principal: Principal) {
    await this.db.run('DELETE FROM sessions WHERE token_hash=?', principal.session.token_hash);
  }
  async logoutAll(principal: Principal) {
    await this.db.run('DELETE FROM sessions WHERE user_id=?', principal.user.id);
  }

  async changePassword(principal: Principal, current: string, next: string) {
    const user = (await this.db.get<UserRecord>(
      'SELECT * FROM users WHERE id=?',
      principal.user.id,
    ))!;
    if (!(await verifyPassword(current, user.password_hash)))
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'The current password is incorrect.');
    const passwordHash = await hashPassword(next);
    await this.db.transaction(async () => {
      const active = await this.db.get<Session>(
        'SELECT * FROM sessions WHERE token_hash=?',
        principal.session.token_hash,
      );
      if (
        !active ||
        active.expires_at <= this.now() ||
        active.last_seen_at + this.config.sessionIdleMs <= this.now() ||
        (await this.db.get<UserRecord>('SELECT * FROM users WHERE id=?', user.id))
          ?.password_hash !== user.password_hash
      )
        throw unauthorized();
      await this.db.run('UPDATE users SET password_hash=? WHERE id=?', passwordHash, user.id);
      await this.db.run('DELETE FROM sessions WHERE user_id=?', user.id);
      await this.db.run(
        'INSERT INTO audit_events VALUES(?,?,?,?,?)',
        randomUUID(),
        user.id,
        'password_changed',
        user.id,
        this.now(),
      );
    });
    return this.createSession({ ...user, password_hash: passwordHash } as UserRecord);
  }
}
