import { randomUUID } from 'node:crypto';
import type { Database } from '../db/database.ts';
import type { Config } from '../config.ts';
import { ApiError, notFound } from '../errors.ts';
import { fromMicro, percentage, safeInteger } from './amounts.ts';
import { isModelId, type ModelId } from '../models/catalog.ts';
import type { TokenUsage } from '../providers/contracts.ts';

type Wallet = { allocated: number; consumed: number; held: number };
type Reservation = {
  id: string;
  user_id: string;
  model: ModelId;
  credit_reserved: number;
  usd_reserved: number;
  credit_actual: number;
  usd_actual: number;
  state: 'reserved' | 'pending' | 'settled' | 'refunded';
  created_at: number;
  finished_at: number | null;
};
const fail = (code: string, message: string) => new ApiError(402, code, message);
const integer = (n: number) => {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Invalid amount.');
};

export function periodStarts(now: number) {
  const date = new Date(now);
  return {
    day: Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    month: Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1),
  };
}

export class CreditService {
  private db: Database;
  private config: Config;
  private now: () => number;
  constructor(db: Database, config: Config, now: () => number) {
    this.db = db;
    this.config = config;
    this.now = now;
  }

  private wallet(userId: string) {
    const wallet = this.db.get<Wallet>(
      'SELECT allocated,consumed,held FROM wallets WHERE user_id=?',
      userId,
    );
    if (!wallet) throw notFound();
    return wallet;
  }

  private total(
    since: number,
    field: 'credit' | 'usd',
    userId?: string,
    model?: ModelId,
    includeHeld = true,
  ) {
    // Pending reservations survive restarts AND calendar boundaries. Never release unknown usage on a timer.
    const sql =
      "SELECT COALESCE(SUM(CASE WHEN state IN ('reserved','pending') THEN " +
      (includeHeld ? field + '_reserved' : '0') +
      ' ELSE ' +
      field +
      "_actual END),0) AS total FROM reservations WHERE (finished_at>=? OR state IN ('reserved','pending'))" +
      (userId ? ' AND user_id=?' : '') +
      (model ? ' AND model=?' : '');
    const params: (number | string)[] = [since];
    if (userId) params.push(userId);
    if (model) params.push(model);
    return this.db.get<{ total: number }>(sql, ...params)!.total;
  }

  summary(userId: string) {
    const wallet = this.wallet(userId);
    const available = wallet.allocated - wallet.consumed - wallet.held;
    const periods = periodStarts(this.now());
    return {
      allocated: fromMicro(wallet.allocated),
      remaining: fromMicro(available),
      consumed: fromMicro(wallet.consumed),
      reserved: fromMicro(wallet.held),
      percentage: percentage(available, wallet.allocated),
      lowUsage: available <= wallet.allocated / 10,
      dailyConsumption: fromMicro(this.total(periods.day, 'credit', userId, undefined, false)),
      monthlyConsumption: fromMicro(this.total(periods.month, 'credit', userId, undefined, false)),
      dailyLimit: fromMicro(this.config.dailyCredits),
      monthlyLimit: fromMicro(this.config.monthlyCredits),
      periodTimezone: 'UTC',
      refill: 'manual' as const,
      perModel: Object.fromEntries(
        ['standard', 'pro', 'max'].map((model) => [
          model,
          fromMicro(this.total(0, 'credit', userId, model as ModelId, false)),
        ]),
      ),
    };
  }

  history(userId: string) {
    this.wallet(userId);
    return this.db
      .all<Reservation>(
        'SELECT * FROM reservations WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 100',
        userId,
      )
      .map((row) => ({
        id: row.id,
        model: row.model,
        state: row.state,
        reserved: fromMicro(row.credit_reserved),
        consumed: fromMicro(row.credit_actual),
        createdAt: new Date(row.created_at).toISOString(),
        finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : null,
      }));
  }

  allocate(
    actorId: string,
    userId: string,
    amount: number,
    reason: string,
    idempotencyKey: string,
  ) {
    integer(amount);
    if (amount === 0)
      throw new ApiError(400, 'INVALID_ALLOCATION', 'The allocation must be greater than zero.');
    return this.db.transaction(() => {
      if (
        this.db.get<{ role: string }>('SELECT role FROM users WHERE id=?', actorId)?.role !==
        'admin'
      )
        throw new ApiError(403, 'FORBIDDEN', 'Administrator access is required.');
      const existing = this.db.get<{ user_id: string; amount: number; actor_id: string }>(
        'SELECT user_id,amount,actor_id FROM allocations WHERE idempotency_key=?',
        'manual:' + idempotencyKey,
      );
      if (existing) {
        if (
          existing.user_id !== userId ||
          existing.amount !== amount ||
          existing.actor_id !== actorId
        )
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'This allocation reference has already been used.',
          );
        return this.summary(userId);
      }
      const wallet = this.wallet(userId);
      const allocated = safeInteger(BigInt(wallet.allocated) + BigInt(amount));
      this.db.run('UPDATE wallets SET allocated=? WHERE user_id=?', allocated, userId);
      this.db.run(
        'INSERT INTO allocations VALUES(?,?,?,?,?,?,?)',
        randomUUID(),
        userId,
        actorId,
        amount,
        reason,
        'manual:' + idempotencyKey,
        this.now(),
      );
      this.db.run(
        'INSERT INTO audit_events VALUES(?,?,?,?,?)',
        randomUUID(),
        actorId,
        'credits_allocated',
        userId,
        this.now(),
      );
      return this.summary(userId);
    });
  }

  /** Internal-only: the HTTP API never accepts frontend-provided quotes, usage or balances. */
  reserve(
    userId: string,
    model: ModelId,
    creditMaximum: number,
    usdMaximum: number,
    idempotencyKey: string,
  ) {
    integer(creditMaximum);
    integer(usdMaximum);
    if (!isModelId(model) || !creditMaximum || !usdMaximum)
      throw new RangeError('A positive verified reservation is required.');
    return this.db.transaction(() => {
      if (this.db.get('SELECT reservation_id FROM spending_halts LIMIT 1'))
        throw new ApiError(
          503,
          'SPENDING_HALTED',
          'AI generation is paused while usage is reviewed.',
        );
      const existing = this.db.get<Reservation>(
        'SELECT * FROM reservations WHERE user_id=? AND idempotency_key=?',
        userId,
        idempotencyKey,
      );
      if (existing) {
        if (
          existing.model !== model ||
          existing.credit_reserved !== creditMaximum ||
          existing.usd_reserved !== usdMaximum
        )
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'This request reference has already been used.',
          );
        return existing.id;
      }
      const wallet = this.wallet(userId);
      if (creditMaximum > wallet.allocated - wallet.consumed - wallet.held)
        throw fail(
          'INSUFFICIENT_CREDITS',
          'There are not enough available credits for this request.',
        );
      const { day, month } = periodStarts(this.now());
      if (creditMaximum > this.config.dailyCredits - this.total(day, 'credit', userId))
        throw fail('DAILY_LIMIT', 'Your daily AI usage limit has been reached.');
      if (creditMaximum > this.config.monthlyCredits - this.total(month, 'credit', userId))
        throw fail('MONTHLY_LIMIT', 'Your monthly AI usage limit has been reached.');
      const limits = this.config.modelLimits[model];
      if (
        creditMaximum > limits.daily - this.total(day, 'credit', userId, model) ||
        creditMaximum > limits.monthly - this.total(month, 'credit', userId, model)
      )
        throw fail('MODEL_LIMIT', 'The usage limit for this model has been reached.');
      if (usdMaximum > this.config.globalMonthlyUsd - this.total(month, 'usd'))
        throw fail(
          'GLOBAL_LIMIT',
          'AI generation is temporarily paused by the service spending limit.',
        );
      const id = randomUUID();
      this.db.run('UPDATE wallets SET held=held+? WHERE user_id=?', creditMaximum, userId);
      this.db.run(
        "INSERT INTO reservations(id,user_id,model,credit_reserved,usd_reserved,state,idempotency_key,created_at) VALUES(?,?,?,?,?,'reserved',?,?)",
        id,
        userId,
        model,
        creditMaximum,
        usdMaximum,
        idempotencyKey,
        this.now(),
      );
      return id;
    });
  }

  markPending(id: string) {
    this.db.run("UPDATE reservations SET state='pending' WHERE id=? AND state='reserved'", id);
  }

  reconcile(id: string, actual: { creditsMicro: number; usdMicro: number }, usage: TokenUsage) {
    for (const amount of [actual.creditsMicro, actual.usdMicro, ...Object.values(usage)])
      integer(amount);
    if (usage.cachedInputTokens > usage.inputTokens)
      throw new RangeError('Invalid cached input usage.');
    const exceeded = this.db.transaction(() => {
      const row = this.db.get<Reservation>('SELECT * FROM reservations WHERE id=?', id);
      if (!row) throw notFound();
      if (row.state === 'settled' || row.state === 'refunded') {
        if (row.credit_actual !== actual.creditsMicro || row.usd_actual !== actual.usdMicro)
          throw new ApiError(409, 'USAGE_CONFLICT', 'Usage has already been reconciled.');
        return;
      }
      if (actual.creditsMicro > row.credit_reserved || actual.usdMicro > row.usd_reserved) {
        this.db.run(
          'INSERT INTO spending_halts VALUES(?,?,?,?) ON CONFLICT(reservation_id) DO UPDATE SET reported_credits=MAX(reported_credits,excluded.reported_credits),reported_usd=MAX(reported_usd,excluded.reported_usd)',
          id,
          actual.creditsMicro,
          actual.usdMicro,
          this.now(),
        );
        this.db.run("UPDATE reservations SET state='pending' WHERE id=?", id);
        this.db.run(
          'INSERT INTO audit_events VALUES(?,?,?,?,?)',
          randomUUID(),
          null,
          'reservation_exceeded',
          id,
          this.now(),
        );
        return true;
      }
      if (this.db.get('SELECT reservation_id FROM spending_halts WHERE reservation_id=?', id))
        throw new ApiError(
          503,
          'SPENDING_HALTED',
          'This usage discrepancy requires operator review.',
        );
      this.db.run(
        'UPDATE wallets SET consumed=consumed+?,held=held-? WHERE user_id=?',
        actual.creditsMicro,
        row.credit_reserved,
        row.user_id,
      );
      this.db.run(
        'UPDATE reservations SET state=?,credit_actual=?,usd_actual=?,input_tokens=?,cached_input_tokens=?,output_tokens=?,finished_at=? WHERE id=?',
        actual.creditsMicro === 0 && actual.usdMicro === 0 ? 'refunded' : 'settled',
        actual.creditsMicro,
        actual.usdMicro,
        usage.inputTokens,
        usage.cachedInputTokens,
        usage.outputTokens,
        this.now(),
        id,
      );
    });
    // Commit the persistent halt before reporting the invariant breach to the caller.
    if (exceeded)
      throw new ApiError(
        503,
        'RESERVATION_EXCEEDED',
        'Usage needs review before this reservation can be released.',
      );
  }

  refundConfirmedUnbilled(id: string) {
    this.reconcile(
      id,
      { creditsMicro: 0, usdMicro: 0 },
      { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
    );
  }
}
