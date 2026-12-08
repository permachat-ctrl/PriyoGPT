import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class Database {
  private connection: DatabaseSync;
  private transactionDepth = 0;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.connection = new DatabaseSync(path);
    this.connection.exec(
      'PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;',
    );
    this.migrate();
  }

  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.connection.prepare(sql).get(...params) as T | undefined;
  }

  all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.connection.prepare(sql).all(...params) as T[];
  }

  run(sql: string, ...params: SQLInputValue[]) {
    return this.connection.prepare(sql).run(...params);
  }

  /** Synchronous callback: never await inside a transaction or hold it during provider calls. */
  transaction<T>(callback: () => T): T {
    const depth = this.transactionDepth++;
    const savepoint = 'nested_' + depth;
    try {
      this.connection.exec(depth === 0 ? 'BEGIN IMMEDIATE' : 'SAVEPOINT ' + savepoint);
    } catch (error) {
      this.transactionDepth--;
      throw error;
    }
    try {
      const result = callback();
      if (result instanceof Promise) throw new Error('Database transactions must be synchronous.');
      this.connection.exec(depth === 0 ? 'COMMIT' : 'RELEASE SAVEPOINT ' + savepoint);
      return result;
    } catch (error) {
      this.connection.exec(depth === 0 ? 'ROLLBACK' : 'ROLLBACK TO SAVEPOINT ' + savepoint);
      if (depth > 0) this.connection.exec('RELEASE SAVEPOINT ' + savepoint);
      throw error;
    } finally {
      this.transactionDepth--;
    }
  }

  close() {
    this.connection.close();
  }

  private migrate() {
    this.transaction(() => {
      const version = this.get<{ user_version: number }>('PRAGMA user_version')!.user_version;
      if (version > 4) throw new Error('Database was created by a newer server version.');
      if (version < 1)
        this.connection.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY, username TEXT NOT NULL, canonical_username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
        created_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        csrf_token TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX sessions_user ON sessions(user_id);
      CREATE TABLE wallets (
        user_id TEXT PRIMARY KEY REFERENCES users(id), allocated INTEGER NOT NULL CHECK(allocated >= 0 AND allocated <= 9007199254740991),
        consumed INTEGER NOT NULL DEFAULT 0 CHECK(consumed >= 0), held INTEGER NOT NULL DEFAULT 0 CHECK(held >= 0),
        CHECK(consumed + held <= allocated)
      ) STRICT;
      CREATE TABLE allocations (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), actor_id TEXT REFERENCES users(id),
        amount INTEGER NOT NULL CHECK(amount > 0), reason TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE reservations (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), model TEXT NOT NULL CHECK(model IN ('standard','pro','max')),
        credit_reserved INTEGER NOT NULL CHECK(credit_reserved > 0), usd_reserved INTEGER NOT NULL CHECK(usd_reserved > 0),
        credit_actual INTEGER NOT NULL DEFAULT 0 CHECK(credit_actual >= 0), usd_actual INTEGER NOT NULL DEFAULT 0 CHECK(usd_actual >= 0),
        state TEXT NOT NULL CHECK(state IN ('reserved','pending','settled','refunded')),
        idempotency_key TEXT NOT NULL, created_at INTEGER NOT NULL, finished_at INTEGER,
        input_tokens INTEGER, cached_input_tokens INTEGER, output_tokens INTEGER,
        UNIQUE(user_id, idempotency_key), CHECK(credit_actual <= credit_reserved AND usd_actual <= usd_reserved)
      ) STRICT;
      CREATE INDEX reservations_usage ON reservations(user_id, finished_at, model);
      CREATE INDEX reservations_pending ON reservations(state);
      CREATE TABLE conversations (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL,
        model TEXT NOT NULL CHECK(model IN ('standard','pro','max')), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX conversations_user ON conversations(user_id, updated_at DESC);
      CREATE TABLE messages (
        id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        sequence INTEGER NOT NULL, role TEXT NOT NULL CHECK(role IN ('user','assistant')),
        content TEXT NOT NULL, model TEXT CHECK(model IN ('standard','pro','max')),
        created_at INTEGER NOT NULL, UNIQUE(conversation_id, sequence)
      ) STRICT;
      CREATE TABLE rate_limits (
        key TEXT PRIMARY KEY, count INTEGER NOT NULL, resets_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE audit_events (
        id TEXT PRIMARY KEY, actor_id TEXT REFERENCES users(id), action TEXT NOT NULL,
        target_id TEXT NOT NULL, created_at INTEGER NOT NULL
      ) STRICT;
      PRAGMA user_version=1;
    `);
      if (version < 2)
        this.connection.exec(`
      CREATE TABLE spending_halts (
        reservation_id TEXT PRIMARY KEY REFERENCES reservations(id),
        reported_credits INTEGER NOT NULL, reported_usd INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      ) STRICT;
      PRAGMA user_version=2;
    `);
      if (version < 3)
        this.connection.exec(`
        CREATE TABLE generation_jobs (
          id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
          conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
          message_id TEXT NOT NULL, model TEXT NOT NULL,
          reservation_id TEXT NOT NULL UNIQUE REFERENCES reservations(id),
          assistant_id TEXT, state TEXT NOT NULL CHECK(state IN ('running','completed','failed','pending')),
          created_at INTEGER NOT NULL, UNIQUE(user_id, id)
        ) STRICT;
        CREATE INDEX generation_conversation ON generation_jobs(conversation_id,state);
        PRAGMA user_version=3;
      `);
      if (version < 4)
        this.connection.exec(`
        ALTER TABLE conversations ADD COLUMN custom_title INTEGER NOT NULL DEFAULT 0 CHECK(custom_title IN (0,1));
        PRAGMA user_version=4;
      `);
    });
  }
}
