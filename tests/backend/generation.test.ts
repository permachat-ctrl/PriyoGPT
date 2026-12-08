import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../server/app.ts';
import { Database } from '../../server/db/database.ts';
import { loadConfig } from '../../server/config.ts';
import { AuthService } from '../../server/auth/service.ts';
import { CreditService } from '../../server/credits/service.ts';
import { GenerationService, type GenerateInput } from '../../server/generation/service.ts';
import { loadGenerationRuntime } from '../../server/generation/runtime.ts';
import { generationFixture } from '../support/generation-fixture.ts';

const input = (text = 'Fixture question'): GenerateInput => ({
  requestId: randomUUID(),
  conversationId: randomUUID(),
  model: 'standard',
  message: { id: randomUUID(), content: text },
});
const consume = async (stream: AsyncIterable<unknown>) => {
  const events = [];
  for await (const event of stream) events.push(event);
  return events;
};
const code = (expected: string) => (error: unknown) => {
  assert.equal((error as { code: string }).code, expected);
  return true;
};
const signal = () => new AbortController().signal;
const seed = async (db: Database) => {
  const id = randomUUID();
  await db.run(
    'INSERT INTO users(id,username,canonical_username,password_hash,created_at) VALUES(?,?,?,?,?)',
    id,
    id,
    id,
    'test-only',
    Date.now(),
  );
  await db.run('INSERT INTO wallets(user_id,allocated) VALUES(?,?)', id, 10_000_000_000);
  return id;
};

test('enabled generation runs through HTTP, persists context, settles usage, and replays without duplicate charges', async (t) => {
  const db = await Database.open(':memory:');
  const config = loadConfig({});
  const runtime = generationFixture();
  const user = await seed(db);
  const auth = new AuthService(db, config, Date.now);
  const session = await auth.createSession({
    id: user,
    username: user,
    role: 'user',
    created_at: Date.now(),
  });
  const app = await createApp(config, { db, generation: runtime });
  t.after(async () => {
    await app.close();
    db.close();
  });
  const headers = {
    cookie: 'priyogpt_session=' + session.token,
    origin: config.origin,
    'x-csrf-token': session.csrfToken,
  };
  const body = input();
  assert.equal((await app.inject('/api/models')).json().generationAvailable, true);
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/generate',
        headers: { origin: config.origin },
        payload: body,
      })
    ).statusCode,
    401,
  );
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/generate',
        headers: { ...headers, 'x-csrf-token': 'bad' },
        payload: body,
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/generate',
        headers,
        payload: { ...body, credits: 0 },
      })
    ).statusCode,
    400,
  );
  const response = await app.inject({
    method: 'POST',
    url: '/api/generate',
    headers,
    payload: body,
  });
  assert.equal(response.statusCode, 200, response.body);
  assert.match(String(response.headers['content-type']), /text\/event-stream/);
  assert.match(response.body, /Test gateway response/);
  assert.match(response.body, /"type":"done"/);
  assert.doesNotMatch(response.body, /test-only-key|gpt-4o-mini|claude-haiku|gemini-3\.8/);
  const credits = new CreditService(db, config, Date.now);
  assert.equal((await credits.summary(user)).consumed, '0.137');
  assert.equal((await credits.summary(user)).reserved, '0');
  assert.equal((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM messages'))!.n, 2);
  const repeated = await app.inject({
    method: 'POST',
    url: '/api/generate',
    headers,
    payload: body,
  });
  assert.equal(repeated.statusCode, 200);
  assert.equal((await credits.summary(user)).consumed, '0.137');
  assert.equal((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM messages'))!.n, 2);
  let context: string[] = [];
  runtime.provider = {
    configured: true,
    async *stream(request) {
      context = request.messages.map((message) => message.role + ':' + message.content);
      assert.equal(request.model, 'max');
      yield { type: 'delta', text: 'Follow-up fixture' };
      yield { type: 'usage', usage: { inputTokens: 40, cachedInputTokens: 10, outputTokens: 9 } };
    },
  };
  const next = {
    ...input('Follow up'),
    conversationId: body.conversationId,
    model: 'max' as const,
  };
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/generate', headers, payload: next })).statusCode,
    200,
  );
  assert.deepEqual(context, [
    'user:Fixture question',
    'assistant:Test gateway response for standard.',
    'user:Follow up',
  ]);
  assert.equal((await credits.summary(user)).consumed, '0.959');
  const outsider = await seed(db);
  const service = new GenerationService(db, credits, runtime, Date.now);
  await assert.rejects(
    consume(
      service.stream(outsider, { ...input(), conversationId: body.conversationId }, signal()),
    ),
    code('NOT_FOUND'),
  );
});

test('gateway rejection refunds, retry avoids duplicate user messages, and missing setup reports an error', async (t) => {
  const db = await Database.open(':memory:');
  t.after(() => db.close());
  const user = await seed(db);
  const credits = new CreditService(db, loadConfig({}), Date.now);
  const runtime = generationFixture();
  const service = new GenerationService(db, credits, runtime, Date.now);
  const body = input('Fail once and succeed on retry');
  await assert.rejects(consume(service.stream(user, body, signal())), code('AI_CONNECTION_FAILED'));
  assert.equal((await credits.summary(user)).remaining, '10000');
  assert.equal((await credits.history(user))[0].state, 'refunded');
  await consume(service.stream(user, { ...body, requestId: randomUUID() }, signal()));
  assert.equal(
    (await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM messages WHERE role='user'"))!.n,
    1,
  );
  const unconfigured = loadGenerationRuntime({
    AI_GENERATION_ENABLED: 'true',
    AI_API_KEY: 'test-only-key',
  });
  await assert.rejects(
    consume(
      new GenerationService(db, credits, unconfigured, Date.now).stream(user, input(), signal()),
    ),
    code('AI_MODEL_CONFIGURATION_REQUIRED'),
  );
  delete runtime.rates.standard;
  await assert.rejects(
    consume(service.stream(user, input(), signal())),
    code('AI_PRICING_REQUIRED'),
  );
});

test('unknown billing and interrupted consumption keep holds, block concurrent retries and preserve budget caps', async (t) => {
  const db = await Database.open(':memory:');
  t.after(() => db.close());
  const user = await seed(db);
  const config = loadConfig({});
  const credits = new CreditService(db, config, Date.now);
  const runtime = generationFixture();
  const service = new GenerationService(db, credits, runtime, Date.now);
  const body = input('Slow fixture');
  const controller = new AbortController();
  const iterator = service.stream(user, body, controller.signal);
  assert.equal((await iterator.next()).value?.type, 'delta');
  assert.equal((await credits.summary(user)).reserved, '2.8');
  await assert.rejects(
    consume(service.stream(user, { ...body, requestId: randomUUID() }, signal())),
    code('AI_REQUEST_PENDING'),
  );
  controller.abort();
  await iterator.return(undefined);
  assert.equal((await credits.history(user))[0].state, 'pending');
  assert.equal((await credits.summary(user)).reserved, '2.8');
  assert.equal(
    (await db.get<{ state: string }>(
      'SELECT state FROM generation_jobs WHERE id=?',
      body.requestId,
    ))!.state,
    'pending',
  );
  runtime.provider = {
    configured: true,
    async *stream() {
      yield { type: 'delta', text: 'Fixture without usage' };
    },
  };
  await assert.rejects(consume(service.stream(user, input(), signal())), code('AI_USAGE_MISSING'));
  config.globalMonthlyUsd = 1;
  await assert.rejects(consume(service.stream(user, input(), signal())), code('GLOBAL_LIMIT'));
  assert.equal((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM conversations'))!.n, 2);
});

test('nested reservation transactions roll back with their parent', async (t) => {
  const db = await Database.open(':memory:');
  t.after(() => db.close());
  const user = await seed(db);
  const credits = new CreditService(db, loadConfig({}), Date.now);
  await assert.rejects(
    db.transaction(async () => {
      await credits.reserve(user, 'standard', 1000, 1000, 'nested');
      throw new Error('Rollback fixture');
    }),
  );
  assert.equal((await credits.summary(user)).reserved, '0');
  assert.equal((await credits.history(user)).length, 0);
});

test('conversations auto-rename based on topic unless manually renamed', async (t) => {
  const db = await Database.open(':memory:');
  const config = loadConfig({});
  const runtime = generationFixture();
  const user = await seed(db);
  const auth = new AuthService(db, config, Date.now);
  const session = await auth.createSession({
    id: user,
    username: user,
    role: 'user',
    created_at: Date.now(),
  });
  const app = await createApp(config, { db, generation: runtime });
  t.after(async () => {
    await app.close();
    db.close();
  });
  const headers = {
    cookie: 'priyogpt_session=' + session.token,
    origin: config.origin,
    'x-csrf-token': session.csrfToken,
  };
  const conversationId = randomUUID();
  const first = await app.inject({
    method: 'POST',
    url: '/api/generate',
    headers,
    payload: {
      requestId: randomUUID(),
      conversationId,
      model: 'standard',
      message: { id: randomUUID(), content: 'hi' },
    },
  });
  assert.equal(first.statusCode, 200);
  assert.equal(
    (await db.get<{ title: string }>('SELECT title FROM conversations WHERE id=?', conversationId))
      ?.title,
    'New conversation',
  );

  const second = await app.inject({
    method: 'POST',
    url: '/api/generate',
    headers,
    payload: {
      requestId: randomUUID(),
      conversationId,
      model: 'standard',
      message: { id: randomUUID(), content: 'Can you help me build a Python web scraper?' },
    },
  });
  assert.equal(second.statusCode, 200);
  assert.match(second.body, /"type":"title","title":"Python web scraper"/);
  assert.equal(
    (await db.get<{ title: string }>('SELECT title FROM conversations WHERE id=?', conversationId))
      ?.title,
    'Python web scraper',
  );

  const patched = await app.inject({
    method: 'PATCH',
    url: '/api/conversations/' + conversationId,
    headers,
    payload: { title: 'Pinned Custom Title' },
  });
  assert.equal(patched.statusCode, 200);

  const third = await app.inject({
    method: 'POST',
    url: '/api/generate',
    headers,
    payload: {
      requestId: randomUUID(),
      conversationId,
      model: 'standard',
      message: { id: randomUUID(), content: 'Explain SQL indexing strategies' },
    },
  });
  assert.equal(third.statusCode, 200);
  assert.doesNotMatch(third.body, /"type":"title"/);
  assert.equal(
    (await db.get<{ title: string }>('SELECT title FROM conversations WHERE id=?', conversationId))
      ?.title,
    'Pinned Custom Title',
  );
});
