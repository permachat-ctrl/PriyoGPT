import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import {
  createClient,
  type Client,
  type InValue,
  type ResultSet,
  type Transaction,
} from '@libsql/client/http';

export type DatabaseTarget =
  | string
  | {
      path?: string;
      url?: string | null;
      authToken?: string | null;
      fetch?: typeof globalThis.fetch;
    };

type TransactionContext = {
  depth: number;
  tx: Transaction | null;
};

function rowToObject<T>(result: ResultSet, rowIndex: number): T {
  const row = result.rows[rowIndex];
  const record: Record<string, unknown> = {};
  for (let i = 0; i < result.columns.length; i++) {
    record[result.columns[i]] = row[i];
  }
  return record as T;
}

export class Database {
  private connection: DatabaseSync | null = null;
  private client: Client | null = null;
  private txContext = new AsyncLocalStorage<TransactionContext>();
  private mutex: Promise<void> = Promise.resolve();

  private constructor(target: DatabaseTarget) {
    if (typeof target !== 'string' && target.url) {
      this.client = createClient({
        url: target.url,
        authToken: target.authToken || undefined,
        fetch: target.fetch,
      });
      return;
    }
    const path = typeof target === 'string' ? target : target.path || '.data/priyogpt.sqlite';
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.connection = new DatabaseSync(path);
    this.connection.exec(
      'PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;',
    );
  }

  /** Opens a local SQLite or remote libSQL database and runs schema migrations. */
  static async open(target: DatabaseTarget): Promise<Database> {
    const db = new Database(target);
    try {
      await db.migrate();
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  }

  private async serialize<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.mutex;
    let release!: () => void;
    this.mutex = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  async get<T>(sql: string, ...params: SQLInputValue[]): Promise<T | undefined> {
    const store = this.txContext.getStore();
    if (this.client) {
      const executor = store?.tx ?? this.client;
      const result = await executor.execute({ sql, args: params as InValue[] });
      return result.rows.length > 0 ? rowToObject<T>(result, 0) : undefined;
    }
    const exec = () => this.connection!.prepare(sql).get(...params) as T | undefined;
    return store ? exec() : this.serialize(async () => exec());
  }

  async all<T>(sql: string, ...params: SQLInputValue[]): Promise<T[]> {
    const store = this.txContext.getStore();
    if (this.client) {
      const executor = store?.tx ?? this.client;
      const result = await executor.execute({ sql, args: params as InValue[] });
      return result.rows.map((_row, index) => rowToObject<T>(result, index));
    }
    const exec = () => this.connection!.prepare(sql).all(...params) as T[];
    return store ? exec() : this.serialize(async () => exec());
  }

  async run(sql: string, ...params: SQLInputValue[]): Promise<void> {
    const store = this.txContext.getStore();
    if (this.client) {
      const executor = store?.tx ?? this.client;
      await executor.execute({ sql, args: params as InValue[] });
      return;
    }
    const exec = () => {
      this.connection!.prepare(sql).run(...params);
    };
    if (store) exec();
    else await this.serialize(async () => exec());
  }

  private async execScript(sql: string): Promise<void> {
    const store = this.txContext.getStore();
    if (this.client) {
      const executor = store?.tx ?? this.client;
      await executor.executeMultiple(sql);
      return;
    }
    this.connection!.exec(sql);
  }

  /** Serialized write transaction with savepoint support for nested calls. */
  async transaction<T>(callback: () => Promise<T> | T): Promise<T> {
    const store = this.txContext.getStore();
    if (this.client) {
      if (store?.tx) {
        const savepoint = 'nested_' + store.depth;
        await store.tx.execute('SAVEPOINT ' + savepoint);
        try {
          const result = await this.txContext.run(
            { depth: store.depth + 1, tx: store.tx },
            callback,
          );
          await store.tx.execute('RELEASE SAVEPOINT ' + savepoint);
          return result;
        } catch (error) {
          await store.tx.execute('ROLLBACK TO SAVEPOINT ' + savepoint);
          await store.tx.execute('RELEASE SAVEPOINT ' + savepoint);
          throw error;
        }
      }
      const tx = await this.client.transaction('write');
      try {
        await tx.execute('PRAGMA foreign_keys=ON');
        const result = await this.txContext.run({ depth: 1, tx }, callback);
        await tx.commit();
        return result;
      } catch (error) {
        if (!tx.closed) await tx.rollback().catch(() => {});
        throw error;
      } finally {
        tx.close();
      }
    }

    if (store) {
      const savepoint = 'nested_' + store.depth;
      this.connection!.exec('SAVEPOINT ' + savepoint);
      try {
        const result = await this.txContext.run({ depth: store.depth + 1, tx: null }, callback);
        this.connection!.exec('RELEASE SAVEPOINT ' + savepoint);
        return result;
      } catch (error) {
        this.connection!.exec('ROLLBACK TO SAVEPOINT ' + savepoint);
        this.connection!.exec('RELEASE SAVEPOINT ' + savepoint);
        throw error;
      }
    }

    return this.serialize(async () => {
      this.connection!.exec('BEGIN IMMEDIATE');
      try {
        const result = await this.txContext.run({ depth: 1, tx: null }, callback);
        this.connection!.exec('COMMIT');
        return result;
      } catch (error) {
        this.connection!.exec('ROLLBACK');
        throw error;
      }
    });
  }

  close() {
    this.connection?.close();
    this.client?.close();
  }

  private async migrate() {
    await this.transaction(async () => {
      const version = (await this.get<{ user_version: number }>('PRAGMA user_version'))!
        .user_version;
      if (version > 4) throw new Error('Database was created by a newer server version.');
      if (version < 1)
        await this.execScript(`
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
        await this.execScript(`
      CREATE TABLE spending_halts (
        reservation_id TEXT PRIMARY KEY REFERENCES reservations(id),
        reported_credits INTEGER NOT NULL, reported_usd INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      ) STRICT;
      PRAGMA user_version=2;
    `);
      if (version < 3)
        await this.execScript(`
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
        await this.execScript(`
        ALTER TABLE conversations ADD COLUMN custom_title INTEGER NOT NULL DEFAULT 0 CHECK(custom_title IN (0,1));
        PRAGMA user_version=4;
      `);
    });
  }
}
