import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AiGatewayProvider } from '../../server/providers/gateway.ts';
import { loadProviderConfig } from '../../server/providers/configuration.ts';
import { type ProviderEvent, type ProviderRequest } from '../../server/providers/contracts.ts';
import { serverEvents } from '../../server/providers/sse.ts';
import { loadGenerationRuntime } from '../../server/generation/runtime.ts';

const request = (model: ProviderRequest['model'] = 'standard'): ProviderRequest => ({
  model,
  messages: [{ role: 'user', content: 'Fixture input' }],
  inputTokenUpperBound: 50,
  maximumOutputTokens: 100,
  signal: new AbortController().signal,
});
const configuration = () =>
  loadProviderConfig({
    AI_PROVIDER: 'openai_compatible',
    AI_BASE_URL: 'https://gateway.example.test/v1',
    AI_API_KEY: 'test-only-key',
    AI_MODEL_STANDARD: 'model-chat',
    AI_MODEL_PRO: 'model-responses',
    AI_MODEL_MAX: 'model-claude',
    AI_PROTOCOL_STANDARD: 'chat',
    AI_PROTOCOL_PRO: 'responses',
    AI_PROTOCOL_MAX: 'claude_native',
    AI_CONTEXT_TOKENS_STANDARD: '1000',
    AI_CONTEXT_TOKENS_PRO: '1000',
    AI_CONTEXT_TOKENS_MAX: '1000',
    AI_OUTPUT_TOKENS_STANDARD: '200',
    AI_OUTPUT_TOKENS_PRO: '200',
    AI_OUTPUT_TOKENS_MAX: '200',
  });
const gather = async (provider: AiGatewayProvider, input = request()) => {
  const events: ProviderEvent[] = [];
  for await (const event of provider.stream(input)) events.push(event);
  return events;
};
const payload = (data: unknown, event = '') =>
  (event ? 'event: ' + event + '\r\n' : '') +
  'data: ' +
  (typeof data === 'string' ? data : JSON.stringify(data)) +
  '\r\n\r\n';
const response = (text: string) =>
  new Response(text, { headers: { 'Content-Type': 'text/event-stream' } });
const errorCode = (value: string) => (error: unknown) => {
  assert.equal((error as { code: string }).code, value);
  return true;
};

test('auto-detects standard providers from keys, supplies built-in rate cards, and validates URLs', async () => {
  const openai = loadGenerationRuntime({
    AI_GENERATION_ENABLED: 'true',
    AI_API_KEY: 'sk-test-openai-key',
  });
  assert.equal(openai.config.provider, 'openai');
  assert.equal(openai.config.baseUrl, 'https://api.openai.com/v1');
  assert.equal(openai.config.models.standard.id, 'gpt-4o-mini');
  assert.equal(openai.config.models.pro.id, 'gpt-4.1-mini');
  assert.equal(openai.config.models.max.id, 'gpt-4.1');
  assert.equal(openai.provider.configured, true);
  assert.ok(openai.rates.standard && openai.rates.pro && openai.rates.max);

  const anthropic = loadGenerationRuntime({
    AI_GENERATION_ENABLED: 'true',
    AI_API_KEY: 'sk-ant-test-key',
  });
  assert.equal(anthropic.config.provider, 'anthropic');
  assert.equal(anthropic.config.models.pro.protocol, 'claude_native');
  assert.equal(anthropic.config.models.pro.id, 'claude-sonnet-4-5');

  const gemini = loadGenerationRuntime({
    AI_GENERATION_ENABLED: 'true',
    GEMINI_API_KEY: 'AIzaTestGeminiKey',
  });
  assert.equal(gemini.config.provider, 'gemini');
  assert.equal(gemini.config.baseUrl, 'https://generativelanguage.googleapis.com/v1beta');
  assert.equal(gemini.config.models.standard.protocol, 'gemini_native');
  assert.equal(gemini.config.models.standard.id, 'gemini-3.8-flash');

  const openrouter = loadProviderConfig({ AI_API_KEY: 'sk-or-v1-test-key' });
  assert.equal(openrouter.provider, 'openrouter');
  assert.equal(openrouter.baseUrl, 'https://openrouter.ai/api/v1');

  const groq = loadProviderConfig({ GROQ_API_KEY: 'gsk_test_key' });
  assert.equal(groq.provider, 'groq');
  assert.equal(groq.baseUrl, 'https://api.groq.com/openai/v1');

  const localGateway = loadProviderConfig({
    AI_API_KEY: 'local-key',
    AI_BASE_URL: 'http://127.0.0.1:11434/v1',
  });
  assert.equal(localGateway.provider, 'openai_compatible');
  assert.equal(localGateway.baseUrl, 'http://127.0.0.1:11434/v1');

  const unconfigured = loadProviderConfig({ AI_API_KEY: 'test-only-key' });
  assert.equal(unconfigured.provider, 'unconfigured');
  let calls = 0;
  const provider = new AiGatewayProvider(unconfigured, async () => {
    calls++;
    return response('');
  });
  assert.equal(provider.configured, false);
  await assert.rejects(gather(provider), errorCode('AI_CONFIGURATION_REQUIRED'));
  assert.equal(calls, 0);

  assert.equal(loadGenerationRuntime({}).enabled, false);
  assert.equal(loadGenerationRuntime({ AI_GENERATION_ENABLED: 'true' }).enabled, true);
  assert.throws(() => loadProviderConfig({ AI_BASE_URL: 'http://api.openai.com/v1' }));
  assert.throws(() =>
    loadProviderConfig({ AI_BASE_URL: 'https://user:password@api.openai.com/v1' }),
  );
  assert.throws(() => loadProviderConfig({ AI_PROVIDER: 'agentrouter' }));
  assert.throws(() => loadProviderConfig({ AI_PROTOCOL_PRO: 'automatic' }));
});

test('SSE decoder preserves split Unicode, CRLF, comments and multiline events and cancels the reader', async () => {
  const bytes = new TextEncoder().encode(
    ': comment\r\nevent: example\r\ndata: hello 🌿\r\ndata: world\r\n\r\n',
  );
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 2) controller.enqueue(bytes.slice(i, i + 2));
    },
    cancel() {
      cancelled = true;
    },
  });
  for await (const event of serverEvents(body, new AbortController().signal)) {
    assert.deepEqual(event, { event: 'example', data: 'hello 🌿\nworld' });
    break;
  }
  assert.equal(cancelled, true);
});

test('chat protocol uses Bearer auth, allows snapshot version tags, and reports actual cached/context usage', async () => {
  const provider = new AiGatewayProvider(configuration(), async (url, options) => {
    assert.equal(url, 'https://gateway.example.test/v1/chat/completions');
    assert.equal(options?.redirect, 'error');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer test-only-key');
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, 'model-chat');
    assert.equal(body.max_tokens, 100);
    assert.deepEqual(body.messages, request().messages);
    assert.equal(body.stream_options.include_usage, true);
    return response(
      payload({
        model: 'model-chat-2026-01-01',
        choices: [{ delta: { content: 'Synthetic fixture.' } }],
      }) +
        payload({
          model: 'model-chat-2026-01-01',
          choices: [],
          usage: {
            prompt_tokens: 40,
            completion_tokens: 9,
            prompt_tokens_details: { cached_tokens: 10 },
            completion_tokens_details: { reasoning_tokens: 3 },
          },
        }) +
        payload('[DONE]'),
    );
  });
  const events = await gather(provider);
  assert.deepEqual(events, [
    { type: 'delta', text: 'Synthetic fixture.' },
    { type: 'usage', usage: { inputTokens: 40, cachedInputTokens: 10, outputTokens: 9 } },
  ]);
});

test('Responses protocol has its own request shape, deltas and terminal usage', async () => {
  const provider = new AiGatewayProvider(configuration(), async (url, options) => {
    assert.equal(url, 'https://gateway.example.test/v1/responses');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer test-only-key');
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, 'model-responses');
    assert.equal(body.max_output_tokens, 100);
    assert.equal(body.store, false);
    assert.deepEqual(body.input, request().messages);
    assert.equal(body.messages, undefined);
    return response(
      payload({ type: 'response.created', response: { model: body.model } }) +
        payload({ type: 'response.output_text.delta', delta: 'Another fixture.' }) +
        payload({
          type: 'response.completed',
          response: {
            model: body.model,
            usage: {
              input_tokens: 30,
              output_tokens: 7,
              input_tokens_details: { cached_tokens: 5 },
            },
          },
        }),
    );
  });
  const events = await gather(provider, request('pro'));
  assert.deepEqual(events.at(-1), {
    type: 'usage',
    usage: { inputTokens: 30, cachedInputTokens: 5, outputTokens: 7 },
  });
});

test('Anthropic native Messages uses x-api-key header and does not double-count cached tokens', async () => {
  const provider = new AiGatewayProvider(configuration(), async (url, options) => {
    assert.equal(url, 'https://gateway.example.test/v1/messages');
    const headers = new Headers(options?.headers);
    assert.equal(headers.get('x-api-key'), 'test-only-key');
    assert.equal(headers.get('Authorization'), null);
    assert.equal(headers.get('anthropic-version'), '2023-06-01');
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, 'model-claude');
    return response(
      payload({
        type: 'message_start',
        message: {
          model: 'model-claude-20250929',
          usage: { input_tokens: 20, cache_read_input_tokens: 10, output_tokens: 0 },
        },
      }) +
        payload({
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 'Native fixture.' },
        }) +
        payload({ type: 'message_delta', usage: { output_tokens: 5 } }) +
        payload({ type: 'message_stop' }),
    );
  });
  const events = await gather(provider, request('max'));
  assert.deepEqual(events.at(-1), {
    type: 'usage',
    usage: { inputTokens: 30, cachedInputTokens: 10, outputTokens: 5 },
  });
});

test('Gemini native streaming uses x-goog-api-key, filters thought parts, and includes thinking tokens in output usage', async () => {
  const geminiConfig = loadProviderConfig({ GEMINI_API_KEY: 'AIzaTestKey' });
  const provider = new AiGatewayProvider(geminiConfig, async (url, options) => {
    assert.equal(
      url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse',
    );
    const headers = new Headers(options?.headers);
    assert.equal(headers.get('x-goog-api-key'), 'AIzaTestKey');
    assert.equal(headers.get('Authorization'), null);
    const body = JSON.parse(String(options?.body));
    assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: 'Fixture input' }] }]);
    assert.equal(body.generationConfig.maxOutputTokens, 100);
    return response(
      payload({
        modelVersion: 'gemini-3.8-flash-001',
        candidates: [
          { content: { parts: [{ text: 'internal reasoning', thought: true }, { text: 'Hello ' }] } },
        ],
      }) +
        payload({
          modelVersion: 'gemini-3.8-flash-001',
          candidates: [{ content: { parts: [{ text: 'world.' }] }, finishReason: 'STOP' }],
          usageMetadata: {
            promptTokenCount: 25,
            cachedContentTokenCount: 5,
            candidatesTokenCount: 8,
            thoughtsTokenCount: 4,
          },
        }),
    );
  });
  const events = await gather(provider, request('standard'));
  assert.deepEqual(events, [
    { type: 'delta', text: 'Hello ' },
    { type: 'delta', text: 'world.' },
    { type: 'usage', usage: { inputTokens: 25, cachedInputTokens: 5, outputTokens: 12 } },
  ]);
});

test('provider errors stay sanitized; missing usage, tier downgrade substitution and early disconnect never succeed', async () => {
  const authFailure = new AiGatewayProvider(
    configuration(),
    async () => new Response('private upstream detail test-only-key', { status: 401 }),
  );
  await assert.rejects(gather(authFailure), errorCode('AI_AUTH_FAILED'));
  for (const [status, expected] of [
    [403, 'AI_MODEL_UNAVAILABLE'],
    [404, 'AI_MODEL_UNAVAILABLE'],
    [429, 'AI_RATE_LIMITED'],
    [500, 'AI_PROVIDER_ERROR'],
  ] as const) {
    await assert.rejects(
      gather(
        new AiGatewayProvider(
          configuration(),
          async () => new Response('private provider details', { status }),
        ),
      ),
      errorCode(expected),
    );
  }
  const mismatch = new AiGatewayProvider(configuration(), async () =>
    response(
      payload({ model: 'model-chat-mini', choices: [{ delta: { content: 'Downgraded model' } }] }),
    ),
  );
  await assert.rejects(gather(mismatch), errorCode('AI_MODEL_MISMATCH'));
  const missingUsage = new AiGatewayProvider(configuration(), async () =>
    response(payload({ model: 'model-chat', choices: [] }) + payload('[DONE]')),
  );
  await assert.rejects(gather(missingUsage), errorCode('AI_USAGE_MISSING'));
  const incomplete = new AiGatewayProvider(configuration(), async () =>
    response(payload({ model: 'model-chat', choices: [{ delta: { content: 'Partial' } }] })),
  );
  await assert.rejects(gather(incomplete), errorCode('AI_RESPONSE_INCOMPLETE'));
});

test('context bounds, preflight cancellation and request timeout stop transport safely', async () => {
  let calls = 0;
  const provider = new AiGatewayProvider(configuration(), async () => {
    calls++;
    return response('');
  });
  await assert.rejects(
    gather(provider, { ...request(), inputTokenUpperBound: 901 }),
    errorCode('AI_CONTEXT_LIMIT'),
  );
  await assert.rejects(
    gather(provider, { ...request(), maximumOutputTokens: 201 }),
    errorCode('AI_CONTEXT_LIMIT'),
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(gather(provider, { ...request(), signal: controller.signal }), {
    name: 'AbortError',
  });
  assert.equal(calls, 0);
  const config = configuration();
  config.timeoutMs = 15;
  const waiting = new AiGatewayProvider(
    config,
    async (_url, options) =>
      new Promise((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), {
          once: true,
        });
      }),
  );
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    await assert.rejects(gather(waiting), { name: 'TimeoutError' });
  } finally {
    clearTimeout(keepAlive);
  }
});
