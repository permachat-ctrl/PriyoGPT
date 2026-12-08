import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Database } from '../../server/db/database.ts';
import { createApp } from '../../server/app.ts';
import { loadConfig } from '../../server/config.ts';
import { AuthService } from '../../server/auth/service.ts';
import { validatePassword } from '../../server/auth/passwords.ts';
import { CreditService } from '../../server/credits/service.ts';
import { toMicro, fromMicro, percentage } from '../../server/credits/amounts.ts';
import { quoteTokens, type VerifiedRateCard } from '../../server/accounting/tokens.ts';

const password = 'a long test-only passphrase';
const start = Date.UTC(2026, 10, 12, 12);
const emptyUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const config = () => loadConfig({});
const code = (expected: string) => (error: unknown) => {
  assert.equal((error as { code?: string }).code, expected);
  return true;
};

async function seed(db: Database, allocated = '10000') {
  const id = randomUUID();
  await db.run(
    'INSERT INTO users(id,username,canonical_username,password_hash,created_at) VALUES(?,?,?,?,?)',
    id,
    id,
    id,
    'test-only-unusable',
    start,
  );
  await db.run('INSERT INTO wallets(user_id,allocated) VALUES(?,?)', id, toMicro(allocated));
  return id;
}

test('configuration keeps confirmed limits and enforces HTTPS in production', () => {
  const c = config();
  assert.equal(c.initialCredits, toMicro('1000'));
  assert.equal(c.dailyCredits, toMicro('200'));
  assert.equal(c.monthlyCredits, toMicro('1000'));
  assert.equal(c.globalMonthlyUsd, toMicro('10'));
  assert.equal(c.modelLimits.max.daily, c.dailyCredits);
  assert.equal(loadConfig({ MAX_DAILY_CREDIT_LIMIT: '20' }).modelLimits.max.daily, toMicro('20'));
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }));
  assert.throws(() => loadConfig({ NODE_ENV: 'production', PUBLIC_ORIGIN: 'http://example.test' }));
  assert.throws(() => loadConfig({ PUBLIC_ORIGIN: 'https://example.test/path' }));
  assert.equal(loadConfig({ TRUST_PROXY: '1' }).trustProxy, 1);
  assert.deepEqual(loadConfig({ TRUST_PROXY: '127.0.0.1, ::1' }).trustProxy, ['127.0.0.1', '::1']);
  assert.throws(() => loadConfig({ TRUST_PROXY: '99' }));
  assert.throws(() => loadConfig({ LOG_LEVEL: 'verbose' }));
  assert.throws(() => loadConfig({ DAILY_CREDIT_LIMIT: '-1' }));
  assert.equal(c.databaseUrl, null);
  assert.equal(
    loadConfig({ TURSO_DATABASE_URL: 'libsql://example.turso.io', TURSO_AUTH_TOKEN: 'tok' })
      .databaseUrl,
    'libsql://example.turso.io',
  );
  assert.throws(() => loadConfig({ TURSO_DATABASE_URL: 'ftp://example.invalid' }));
});

test('HTTP accounts, CSRF, account isolation, password changes and disabled generation', async (t) => {
  const db = await Database.open(':memory:');
  let now = start;
  const c = config();
  const app = await createApp(c, { db, now: () => now });
  t.after(async () => {
    await app.close();
    db.close();
  });
  let cookie = '';
  let csrfToken = '';
  const send = (
    method: 'POST' | 'PATCH' | 'DELETE',
    url: string,
    payload: object,
    extra: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url,
      payload,
      headers: { origin: c.origin, cookie, 'x-csrf-token': csrfToken, ...extra },
    });
  const accept = (response: Awaited<ReturnType<typeof send>>) => {
    cookie = String(response.headers['set-cookie']).split(';')[0];
    csrfToken = response.json().csrfToken;
  };

  assert.equal((await app.inject('/api/auth/session')).json().user, null);
  assert.equal(
    (await send('POST', '/api/auth/register', { username: 'Test_User', password, role: 'admin' }))
      .statusCode,
    400,
  );
  assert.equal(
    (await send('POST', '/api/auth/register', { username: 'Test_User', password: 'short' }))
      .statusCode,
    400,
  );
  const created = await send('POST', '/api/auth/register', { username: 'Test_User', password });
  assert.equal(created.statusCode, 201, created.body);
  assert.equal(created.json().user.role, 'user');
  assert.match(String(created.headers['set-cookie']), /HttpOnly/);
  assert.match(String(created.headers['set-cookie']), /SameSite=Strict/);
  accept(created);
  const owner = created.json().user.id;
  const stored = (await db.get<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id=?',
    owner,
  ))!;
  assert.match(stored.password_hash, /^scrypt\$131072\$8\$1\$/);
  assert.ok(!stored.password_hash.includes(password));
  const digest = createHash('sha256').update(cookie.split('=')[1]).digest('hex');
  assert.ok(await db.get('SELECT token_hash FROM sessions WHERE token_hash=?', digest));
  assert.equal(
    (await send('POST', '/api/auth/register', { username: 'test_USER', password })).statusCode,
    409,
  );
  assert.equal(
    (await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM allocations'))!.count,
    1,
  );
  const usage = await app.inject({ url: '/api/usage', headers: { cookie } });
  assert.equal(usage.json().remaining, '1000');
  assert.equal(usage.json().percentage, 100);
  assert.equal(usage.json().refill, 'manual');
  assert.equal(
    (
      await send('POST', '/api/admin/allocations', {
        userId: owner,
        credits: '10',
        reason: 'test',
        idempotencyKey: randomUUID(),
      })
    ).statusCode,
    403,
  );

  assert.equal(
    (
      await send(
        'POST',
        '/api/conversations',
        { title: 'My notes', model: 'pro' },
        { origin: 'https://untrusted.test' },
      )
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await send(
        'POST',
        '/api/conversations',
        { title: 'My notes', model: 'pro' },
        { 'x-csrf-token': 'é'.repeat(43) },
      )
    ).statusCode,
    403,
  );
  const conversation = await send('POST', '/api/conversations', {
    title: 'My notes',
    model: 'pro',
  });
  assert.equal(conversation.statusCode, 201);
  const path = '/api/conversations/' + conversation.json().id;
  assert.equal(
    (await send('POST', path + '/messages', { content: 'first', role: 'assistant' })).statusCode,
    400,
  );
  await send('POST', path + '/messages', { content: 'first' });
  await send('POST', path + '/messages', { content: 'second' });
  await send('PATCH', path, { title: 'Renamed', model: 'max' });
  const saved = (await app.inject({ url: path, headers: { cookie } })).json();
  assert.equal(saved.title, 'Renamed');
  assert.equal(saved.model, 'max');
  assert.deepEqual(
    saved.messages.map((m: { sequence: number }) => m.sequence),
    [1, 2],
  );
  assert.deepEqual(
    saved.messages.map((m: { role: string }) => m.role),
    ['user', 'user'],
  );
  const firstCookie = cookie;
  const second = await send('POST', '/api/auth/register', { username: 'Second_User', password });
  assert.equal(second.statusCode, 201);
  accept(second);
  assert.equal((await app.inject({ url: path, headers: { cookie } })).statusCode, 404);
  assert.equal((await send('PATCH', path, { title: 'Stolen' })).statusCode, 404);
  assert.equal((await send('DELETE', path, {})).statusCode, 404);
  assert.equal((await send('POST', path + '/messages', { content: 'Stolen' })).statusCode, 404);
  assert.deepEqual(
    (await app.inject({ url: '/api/conversations', headers: { cookie } })).json().conversations,
    [],
  );
  assert.equal(
    (await app.inject({ url: '/api/auth/session', headers: { cookie: firstCookie } })).json().user,
    null,
  );

  const invalid = await send('POST', '/api/auth/login', {
    username: 'Test_User',
    password: 'an incorrect test-only passphrase',
  });
  assert.equal(invalid.statusCode, 401);
  const absent = await send('POST', '/api/auth/login', { username: 'Missing_User', password });
  assert.deepEqual(absent.json(), invalid.json());
  const login = await send('POST', '/api/auth/login', { username: 'test_user', password });
  assert.equal(login.statusCode, 200);
  accept(login);
  const beforeChange = cookie;
  const changed = await send('POST', '/api/auth/password', {
    currentPassword: password,
    newPassword: password + ' changed',
  });
  assert.equal(changed.statusCode, 200, changed.body);
  accept(changed);
  assert.notEqual(cookie, beforeChange);
  assert.equal(
    (await app.inject({ url: '/api/auth/session', headers: { cookie: beforeChange } })).json().user,
    null,
  );
  assert.equal(
    (await send('POST', '/api/auth/login', { username: 'test_user', password })).statusCode,
    401,
  );
  assert.equal((await send('POST', '/api/generate', { model: 'max', credits: 0 })).statusCode, 400);
  const gate = await send('POST', '/api/generate', {
    model: 'max',
    requestId: randomUUID(),
    conversationId: randomUUID(),
    message: { id: randomUUID(), content: 'No provider request should run.' },
  });
  assert.equal(gate.statusCode, 503);
  assert.equal(gate.json().error.code, 'AI_DISABLED');
  assert.equal(
    (await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM reservations'))!.count,
    0,
  );
  assert.equal((await app.inject('/api/models')).json().generationAvailable, false);
  assert.deepEqual(
    (await app.inject('/api/models')).json().models.map((m: { name: string }) => m.name),
    ['PriyoGPT', 'PriyoGPT Pro', 'PriyoGPT Max'],
  );

  assert.equal((await send('DELETE', path, {})).statusCode, 200);
  assert.equal(
    (await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM messages'))!.count,
    0,
  );
  now += 32 * 86400000;
  assert.equal(
    (await app.inject({ url: '/api/auth/session', headers: { cookie } })).json().user,
    null,
  );
  assert.equal((await new CreditService(db, c, () => now).summary(owner)).allocated, '1000');
  assert.equal((await app.inject({ url: '/api/usage', headers: { cookie } })).statusCode, 401);
});

test('secure production cookies, revocation, login throttling and registration closure', async (t) => {
  const c = loadConfig({ NODE_ENV: 'production', PUBLIC_ORIGIN: 'https://priyogpt.test' });
  const db = await Database.open(':memory:');
  const app = await createApp(c, { db, now: () => start });
  t.after(async () => {
    await app.close();
    db.close();
  });
  const auth = new AuthService(db, c, () => start);
  const user = await auth.register('secure_user', password);
  const login = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { origin: c.origin },
    payload: { username: user.username, password },
  });
  assert.equal(login.statusCode, 200);
  assert.match(
    String(login.headers['set-cookie']),
    /^__Host-priyogpt_session=.*;.*Path=\/;.*HttpOnly;.*Secure;.*SameSite=Strict/,
  );
  assert.doesNotMatch(String(login.headers['set-cookie']), /Domain=/);
  const browserCookie = String(login.headers['set-cookie']).split(';')[0];
  const other = await auth.createSession(user);
  const staleLogin = await auth.login(user.username, password);
  const identity = await auth.authenticate(other.token);
  await auth.changePassword(identity, password, password + ' renewed');
  await assert.rejects(auth.createSession(staleLogin), code('AUTH_REQUIRED'));
  await assert.rejects(auth.authenticate(other.token), code('AUTH_REQUIRED'));
  assert.equal(
    (await app.inject({ url: '/api/auth/session', headers: { cookie: browserCookie } })).json()
      .user,
    null,
  );
  const first = await auth.createSession(user);
  const second = await auth.createSession(user);
  await auth.logout(await auth.authenticate(first.token));
  await assert.rejects(auth.authenticate(first.token), code('AUTH_REQUIRED'));
  assert.ok(await auth.authenticate(second.token));
  await auth.logoutAll(await auth.authenticate(second.token));
  await assert.rejects(auth.authenticate(second.token), code('AUTH_REQUIRED'));
  c.registrationEnabled = false;
  await assert.rejects(auth.register('closed_user', password), code('REGISTRATION_CLOSED'));
  // A full bucket denies attempts before any expensive password work occurs.
  const key = 'login:ip:' + createHash('sha256').update('127.0.0.1').digest('hex');
  await db.run('INSERT OR REPLACE INTO rate_limits VALUES(?,10,?)', key, start + 900000);
  const limited = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { origin: c.origin },
    payload: { username: user.username, password },
  });
  assert.equal(limited.statusCode, 429);
});

test('sessions enforce idle and absolute expiry and retain at most ten devices', async (t) => {
  const db = await Database.open(':memory:');
  t.after(() => db.close());
  let now = start;
  const c = config();
  const auth = new AuthService(db, c, () => now);
  const id = await seed(db);
  const user = { id, username: 'expiry_user', role: 'user' as const, created_at: now };
  const idle = await auth.createSession(user);
  now += c.sessionIdleMs;
  await assert.rejects(auth.authenticate(idle.token), code('AUTH_REQUIRED'));
  const absolute = await auth.createSession(user);
  for (let step = 1; step < 14; step++) {
    now += c.sessionIdleMs / 2;
    await auth.authenticate(absolute.token);
  }
  now += c.sessionIdleMs / 2;
  await assert.rejects(auth.authenticate(absolute.token), code('AUTH_REQUIRED'));
  for (let i = 0; i < 12; i++) await auth.createSession(user);
  assert.equal(
    (await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM sessions'))!.count,
    10,
  );
});

test('exact token accounting includes context and cached input with independent multipliers', () => {
  // Synthetic fixture rates only; no provider prices or production conversion are implied.
  const rate: VerifiedRateCard = {
    verifiedAt: '2026-01-01',
    pricingSource: 'test-only synthetic fixture',
    inputUsdMicroPerMillion: toMicro('2'),
    cachedInputUsdMicroPerMillion: toMicro('0.5'),
    outputUsdMicroPerMillion: toMicro('8'),
    creditsMicroPerUsd: toMicro('1000'),
  };
  const usage = { inputTokens: 1000, cachedInputTokens: 200, outputTokens: 300 };
  assert.deepEqual(quoteTokens('standard', usage, rate), { usdMicro: 4100, creditsMicro: 4100000 });
  assert.deepEqual(quoteTokens('pro', usage, rate), { usdMicro: 4100, creditsMicro: 12300000 });
  assert.deepEqual(quoteTokens('max', usage, rate), { usdMicro: 4100, creditsMicro: 24600000 });
  assert.throws(() => quoteTokens('max', { ...usage, cachedInputTokens: 1001 }, rate));
  assert.throws(() => quoteTokens('max', usage, { ...rate, verifiedAt: '' }));
  assert.throws(() => quoteTokens('max', usage, { ...rate, creditsMicroPerUsd: 0 }));
  assert.equal(fromMicro(toMicro('0.000001')), '0.000001');
  assert.equal(fromMicro(toMicro('123.456789')), '123.456789');
  assert.throws(() => toMicro('1.0000001'));
  assert.throws(() => toMicro('9999999999'));
  assert.equal(percentage(toMicro('8500'), toMicro('10000')), 85);
  assert.equal(percentage(20, 10), 100);
  assert.equal(percentage(-10, 100), 0);
  assert.equal(percentage(0, 0), 0);
});

test('reservations, reconciliation and admin allocations are atomic and idempotent', async (t) => {
  const db = await Database.open(':memory:');
  t.after(() => db.close());
  const user = await seed(db);
  const other = await seed(db);
  const credits = new CreditService(
    db,
    loadConfig({ DAILY_CREDIT_LIMIT: '2000', MONTHLY_CREDIT_LIMIT: '10000' }),
    () => start,
  );
  const reserve = () => credits.reserve(user, 'standard', toMicro('1000'), toMicro('1'), 'same');
  const id = await reserve();
  assert.equal(await reserve(), id);
  assert.equal((await credits.summary(user)).remaining, '9000');
  assert.equal((await credits.summary(user)).percentage, 90);
  await credits.markPending(id);
  await credits.reconcile(
    id,
    { creditsMicro: toMicro('400'), usdMicro: toMicro('0.4') },
    { inputTokens: 50, cachedInputTokens: 0, outputTokens: 10 },
  );
  await credits.reconcile(
    id,
    { creditsMicro: toMicro('400'), usdMicro: toMicro('0.4') },
    emptyUsage,
  );
  assert.equal((await credits.summary(user)).remaining, '9600');
  assert.equal((await credits.summary(user)).reserved, '0');
  assert.equal((await credits.summary(user)).dailyConsumption, '400');
  assert.equal((await credits.summary(user)).perModel.standard, '400');
  await assert.rejects(credits.refundConfirmedUnbilled(id), code('USAGE_CONFLICT'));
  await assert.rejects(
    credits.reserve(user, 'pro', toMicro('1000'), toMicro('1'), 'same'),
    code('IDEMPOTENCY_CONFLICT'),
  );
  const unbilled = await credits.reserve(user, 'pro', toMicro('100'), toMicro('1'), 'unbilled');
  await credits.refundConfirmedUnbilled(unbilled);
  await credits.refundConfirmedUnbilled(unbilled);
  assert.equal((await credits.summary(user)).remaining, '9600');
  assert.deepEqual(await credits.history(other), []);
  await assert.rejects(
    credits.allocate(other, user, toMicro('200'), 'Manual test', 'allocation'),
    code('FORBIDDEN'),
  );
  await db.run("UPDATE users SET role='admin' WHERE id=?", other);
  await credits.allocate(other, user, toMicro('200'), 'Manual test', 'allocation');
  await credits.allocate(other, user, toMicro('200'), 'Manual test', 'allocation');
  assert.equal((await credits.summary(user)).allocated, '10200');
  await assert.rejects(
    credits.allocate(other, user, toMicro('201'), 'Manual test', 'allocation'),
    code('IDEMPOTENCY_CONFLICT'),
  );
});

test('wallet, daily, monthly, per-model and global spending caps include reservations', async (t) => {
  const db = await Database.open(':memory:');
  t.after(() => db.close());
  let now = start;
  const c = config();
  const user = await seed(db, '20000');
  const low = await seed(db, '5');
  const credits = new CreditService(db, c, () => now);
  await assert.rejects(
    credits.reserve(low, 'standard', toMicro('6'), 1, 'wallet'),
    code('INSUFFICIENT_CREDITS'),
  );
  c.modelLimits.max.daily = toMicro('50');
  await assert.rejects(
    credits.reserve(user, 'max', toMicro('51'), 1, 'model'),
    code('MODEL_LIMIT'),
  );
  for (let day = 0; day < 5; day++) {
    const id = await credits.reserve(user, 'standard', toMicro('200'), 1, 'day-' + day);
    await assert.rejects(
      credits.reserve(user, 'pro', 1, 1, 'over-daily-' + day),
      code('DAILY_LIMIT'),
    );
    await credits.reconcile(id, { creditsMicro: toMicro('200'), usdMicro: 1 }, emptyUsage);
    now += 86400000;
  }
  await assert.rejects(credits.reserve(user, 'standard', 1, 1, 'monthly'), code('MONTHLY_LIMIT'));
  const other = await seed(db);
  await credits.reserve(other, 'pro', 1, toMicro('9'), 'global');
  await assert.rejects(
    credits.reserve(user, 'standard', 1, toMicro('2'), 'user-monthly'),
    code('MONTHLY_LIMIT'),
  );
  await assert.rejects(
    credits.reserve(low, 'pro', 1, toMicro('2'), 'global-exceeded'),
    code('GLOBAL_LIMIT'),
  );
  now = Date.UTC(2026, 11, 1);
  assert.equal((await credits.summary(user)).allocated, '20000');
  assert.equal((await credits.summary(user)).monthlyConsumption, '0');
  await assert.rejects(
    credits.reserve(low, 'pro', 1, toMicro('2'), 'global-still-held'),
    code('GLOBAL_LIMIT'),
  );
});

test('multiple connections share holds, persist across restart and halt on billing overruns', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'priyogpt-backend-test-'));
  const path = join(directory, 'test.sqlite');
  let db = await Database.open(path);
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const user = await seed(db);
  const second = await Database.open(path);
  const c = loadConfig({ DAILY_CREDIT_LIMIT: '2000', MONTHLY_CREDIT_LIMIT: '10000' });
  const firstService = new CreditService(db, c, () => start);
  const secondService = new CreditService(second, c, () => start);
  const outcomes = await Promise.allSettled([
    firstService.reserve(user, 'standard', toMicro('1500'), toMicro('6'), 'first'),
    secondService.reserve(user, 'standard', toMicro('1500'), toMicro('6'), 'second'),
  ]);
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal((await firstService.summary(user)).reserved, '1500');
  second.close();
  const id = (
    outcomes.find((result) => result.status === 'fulfilled') as PromiseFulfilledResult<string>
  ).value;
  db.close();
  db = await Database.open(path);
  const restored = new CreditService(db, config(), () => Date.UTC(2026, 11, 1));
  assert.equal((await restored.summary(user)).remaining, '8500');
  await assert.rejects(
    restored.reconcile(id, { creditsMicro: toMicro('1600'), usdMicro: toMicro('7') }, emptyUsage),
    code('RESERVATION_EXCEEDED'),
  );
  assert.equal((await restored.summary(user)).reserved, '1500');
  await assert.rejects(restored.refundConfirmedUnbilled(id), code('SPENDING_HALTED'));
  db.close();
  db = await Database.open(path);
  const halted = new CreditService(db, config(), () => Date.UTC(2027, 0, 1));
  await assert.rejects(
    halted.reserve(user, 'standard', 1, 1, 'after-restart'),
    code('SPENDING_HALTED'),
  );
  assert.ok(await db.get("SELECT id FROM audit_events WHERE action='reservation_exceeded'"));
});

test('production static serving supports SPA routes, immutable assets, strict CSP and API isolation', async (t) => {
  const staticDir = mkdtempSync(join(tmpdir(), 'priyogpt-static-test-'));
  mkdirSync(join(staticDir, 'assets'), { recursive: true });
  writeFileSync(join(staticDir, 'index.html'), '<!doctype html><html><body>PriyoGPT</body></html>');
  writeFileSync(join(staticDir, 'assets', 'app.js'), 'console.log("ok");');
  const db = await Database.open(':memory:');
  const c = loadConfig({
    NODE_ENV: 'production',
    PUBLIC_ORIGIN: 'https://priyogpt.test',
    SERVE_STATIC: 'true',
    STATIC_DIR: staticDir,
  });
  const app = await createApp(c, { db, now: () => start });
  t.after(async () => {
    await app.close();
    db.close();
    rmSync(staticDir, { recursive: true, force: true });
  });

  const home = await app.inject({ url: '/' });
  assert.equal(home.statusCode, 200);
  assert.match(home.headers['content-type'] as string, /^text\/html/);
  assert.equal(home.headers['cache-control'], 'no-cache');
  assert.match(home.headers['content-security-policy'] as string, /script-src 'self'/);

  const spa = await app.inject({ url: '/chat/some-conversation-id' });
  assert.equal(spa.statusCode, 200);
  assert.match(spa.body, /PriyoGPT/);

  const asset = await app.inject({ url: '/assets/app.js' });
  assert.equal(asset.statusCode, 200);
  assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable');

  const missingAsset = await app.inject({ url: '/assets/missing.js' });
  assert.equal(missingAsset.statusCode, 404);

  const missingApi = await app.inject({ url: '/api/nonexistent' });
  assert.equal(missingApi.statusCode, 404);
  assert.equal(missingApi.json().error.code, 'NOT_FOUND');

  const traversal = await app.inject({ url: '/..%2Fpackage.json' });
  assert.equal(traversal.statusCode, 404);
});

test('validatePassword enforces 8 to 128 character bounds', () => {
  assert.throws(() => validatePassword('1234567'), code('INVALID_PASSWORD'));
  assert.doesNotThrow(() => validatePassword('12345678'));
  assert.doesNotThrow(() => validatePassword('a'.repeat(128)));
  assert.throws(() => validatePassword('a'.repeat(129)), code('INVALID_PASSWORD'));
});
