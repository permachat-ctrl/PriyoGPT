import { ApiError } from '../errors.ts';
import { ProviderRejectedError } from './errors.ts';
import type { AiProvider, ProviderEvent, ProviderRequest, TokenUsage } from './contracts.ts';
import type { ProviderConfig } from './configuration.ts';
import { serverEvents } from './sse.ts';

type Json = Record<string, unknown>;
const record = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
const count = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new ApiError(
      502,
      'AI_USAGE_INVALID',
      'The provider returned incomplete usage information.',
    );
  return value;
};
const failure = (code: string, message: string) => new ApiError(502, code, message);
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function isExpectedModelId(requestedId: string, reported: string): boolean {
  if (reported === requestedId) return true;
  // Allow dated/numeric snapshot versions (e.g. gpt-4o-mini-2024-07-18, claude-sonnet-4-5-20250929, gemini-3.8-flash-001)
  // while rejecting substitutions to a different model family or tier (e.g. gpt-4.1-mini).
  const snapshotPattern = new RegExp(
    `^${escapeRegExp(requestedId)}-(?:\\d{4}-\\d{2}-\\d{2}|\\d{8}|\\d{3}|latest)$`,
  );
  return snapshotPattern.test(reported);
}

/** Unified streaming AI gateway supporting OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, and OpenAI-compatible APIs. */
export class AiGatewayProvider implements AiProvider {
  private config: ProviderConfig;
  private transport: typeof fetch;
  readonly configured: boolean;

  constructor(config: ProviderConfig, transport: typeof fetch = fetch) {
    this.config = config;
    this.transport = transport;
    this.configured =
      Boolean(config.apiKey) &&
      Object.values(config.models).every(
        (model) => Boolean(model.id) && model.protocol && model.contextTokens && model.outputTokens,
      );
  }

  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const model = this.config.models[request.model];
    if (
      !this.config.apiKey ||
      !model?.id ||
      !model.protocol ||
      !model.contextTokens ||
      !model.outputTokens
    )
      throw new ApiError(503, 'AI_CONFIGURATION_REQUIRED', 'AI generation is not available yet.');
    if (
      !Number.isSafeInteger(request.inputTokenUpperBound) ||
      request.inputTokenUpperBound <= 0 ||
      !Number.isSafeInteger(request.maximumOutputTokens) ||
      request.maximumOutputTokens <= 0 ||
      request.maximumOutputTokens > model.outputTokens ||
      request.inputTokenUpperBound > model.contextTokens - request.maximumOutputTokens
    )
      throw new ApiError(
        400,
        'AI_CONTEXT_LIMIT',
        'This conversation exceeds the configured model limit.',
      );
    if (
      !request.messages.length ||
      request.messages.some(
        (message) =>
          !['user', 'assistant'].includes(message.role) || typeof message.content !== 'string',
      )
    )
      throw new ApiError(400, 'AI_INVALID_MESSAGES', 'The conversation could not be sent.');
    request.signal.throwIfAborted();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(this.config.timeoutMs)]);
    const common = { model: model.id, stream: true };
    let path: string;
    let body: object;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };

    if (model.protocol === 'gemini_native') {
      path = `/models/${encodeURIComponent(model.id)}:streamGenerateContent?alt=sse`;
      headers['x-goog-api-key'] = this.config.apiKey;
      body = {
        contents: request.messages.map((message) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: message.content }],
        })),
        generationConfig: {
          maxOutputTokens: request.maximumOutputTokens,
        },
      };
    } else if (model.protocol === 'claude_native') {
      path = '/messages';
      headers['x-api-key'] = this.config.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      body = { ...common, messages: request.messages, max_tokens: request.maximumOutputTokens };
    } else if (model.protocol === 'responses') {
      path = '/responses';
      headers.Authorization = 'Bearer ' + this.config.apiKey;
      body = {
        ...common,
        input: request.messages,
        max_output_tokens: request.maximumOutputTokens,
        store: false,
      };
    } else {
      path = '/chat/completions';
      headers.Authorization = 'Bearer ' + this.config.apiKey;
      body = {
        ...common,
        messages: request.messages,
        max_tokens: request.maximumOutputTokens,
        stream_options: { include_usage: true },
      };
    }

    let response: Response;
    try {
      response = await this.transport(this.config.baseUrl + path, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        redirect: 'error',
        signal,
      });
    } catch (error) {
      signal.throwIfAborted();
      const cause = record(record(error).cause);
      if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(String(cause.code)))
        throw new ProviderRejectedError(
          502,
          'AI_CONNECTION_FAILED',
          'The AI gateway could not be reached. Start the gateway and try again.',
        );
      throw failure(
        'AI_CONNECTION_FAILED',
        'The AI service could not be reached. Please try again.',
      );
    }

    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401)
        throw new ProviderRejectedError(
          503,
          'AI_AUTH_FAILED',
          'The AI service could not authenticate. Please check the configured API key.',
        );
      if ([403, 404].includes(response.status))
        throw new ProviderRejectedError(
          503,
          'AI_MODEL_UNAVAILABLE',
          'The selected model is unavailable. No other model was substituted.',
        );
      if (response.status === 429)
        throw new ApiError(
          429,
          'AI_RATE_LIMITED',
          'The AI service is busy. Please try again shortly.',
        );
      throw failure('AI_PROVIDER_ERROR', 'The AI service could not complete this request.');
    }

    if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
      await response.body?.cancel();
      throw failure('AI_STREAM_INVALID', 'The AI service returned an unsupported response.');
    }

    let usage: TokenUsage | null = null;
    let matchedModel = false;
    let complete = false;

    const identify = (reported: unknown) => {
      if (reported === undefined) return;
      if (typeof reported !== 'string' || !isExpectedModelId(model.id, reported))
        throw failure(
          'AI_MODEL_MISMATCH',
          'The provider returned a different model. The response was stopped.',
        );
      matchedModel = true;
    };

    const normalizeUsage = (raw: unknown, kind: 'chat' | 'responses'): TokenUsage => {
      const info = record(raw);
      const inputTokens = count(info[kind === 'chat' ? 'prompt_tokens' : 'input_tokens']);
      const outputTokens = count(info[kind === 'chat' ? 'completion_tokens' : 'output_tokens']);
      const details = record(
        info[kind === 'chat' ? 'prompt_tokens_details' : 'input_tokens_details'],
      );
      const cachedInputTokens = count(details.cached_tokens ?? 0);
      if (cachedInputTokens > inputTokens)
        throw failure('AI_USAGE_INVALID', 'The provider returned inconsistent usage information.');
      return { inputTokens, cachedInputTokens, outputTokens };
    };

    try {
      for await (const frame of serverEvents(response.body, signal)) {
        if (frame.data === '[DONE]') {
          if (model.protocol === 'chat') complete = true;
          break;
        }
        let event: Json;
        try {
          event = record(JSON.parse(frame.data));
        } catch {
          throw failure('AI_STREAM_INVALID', 'The AI service returned an unreadable response.');
        }
        const type = typeof event.type === 'string' ? event.type : frame.event;
        if (event.error || type === 'error' || type === 'response.failed')
          throw failure('AI_PROVIDER_ERROR', 'The AI response was interrupted.');

        let delta = '';
        if (model.protocol === 'gemini_native') {
          identify(event.modelVersion);
          const candidate = record(
            Array.isArray(event.candidates) ? event.candidates[0] : undefined,
          );
          const content = record(candidate.content);
          const parts = Array.isArray(content.parts) ? content.parts : [];
          for (const rawPart of parts) {
            const part = record(rawPart);
            if (part.thought !== true && typeof part.text === 'string') {
              delta += part.text;
            }
          }
          if (typeof candidate.finishReason === 'string' && candidate.finishReason) {
            if (['STOP', 'MAX_TOKENS'].includes(candidate.finishReason)) {
              complete = true;
            } else {
              throw failure(
                'AI_RESPONSE_INCOMPLETE',
                'The AI response stopped before it was complete.',
              );
            }
          }
          if (event.usageMetadata) {
            const meta = record(event.usageMetadata);
            const inputTokens = count(meta.promptTokenCount);
            const cachedInputTokens = count(meta.cachedContentTokenCount ?? 0);
            const candidatesTokens = count(meta.candidatesTokenCount ?? 0);
            const thoughtsTokens = count(meta.thoughtsTokenCount ?? 0);
            const outputTokens = count(candidatesTokens + thoughtsTokens);
            if (cachedInputTokens > inputTokens)
              throw failure(
                'AI_USAGE_INVALID',
                'The provider returned inconsistent usage information.',
              );
            usage = { inputTokens, cachedInputTokens, outputTokens };
          }
        } else if (model.protocol === 'chat') {
          identify(event.model);
          const choice = record(Array.isArray(event.choices) ? event.choices[0] : undefined);
          const content = record(choice.delta).content;
          if (typeof content === 'string') delta = content;
          if (event.usage) usage = normalizeUsage(event.usage, 'chat');
        } else if (model.protocol === 'responses') {
          const result = record(event.response);
          identify(result.model);
          if (type === 'response.output_text.delta' && typeof event.delta === 'string')
            delta = event.delta;
          if (type === 'response.completed') {
            usage = normalizeUsage(result.usage, 'responses');
            complete = true;
          }
          if (type === 'response.incomplete')
            throw failure(
              'AI_RESPONSE_INCOMPLETE',
              'The AI response stopped before it was complete.',
            );
        } else {
          if (type === 'message_start') {
            const message = record(event.message);
            identify(message.model);
            const info = record(message.usage);
            if (count(info.cache_creation_input_tokens ?? 0) > 0)
              throw failure(
                'AI_USAGE_UNSUPPORTED',
                'This response includes a billing category that needs administrator configuration.',
              );
            const cachedInputTokens = count(info.cache_read_input_tokens ?? 0);
            const inputTokens = count(info.input_tokens) + cachedInputTokens;
            count(inputTokens);
            usage = { inputTokens, cachedInputTokens, outputTokens: count(info.output_tokens) };
          }
          if (type === 'content_block_delta') {
            const content = record(event.delta);
            if (content.type === 'text_delta' && typeof content.text === 'string')
              delta = content.text;
          }
          if (type === 'message_delta' && usage)
            usage = { ...usage, outputTokens: count(record(event.usage).output_tokens) };
          if (type === 'message_stop') complete = true;
        }

        if (delta) {
          if (!matchedModel)
            throw failure(
              'AI_MODEL_UNCONFIRMED',
              'The provider did not identify the selected model.',
            );
          yield { type: 'delta', text: delta };
        }
      }
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof ApiError) throw error;
      throw failure('AI_STREAM_INTERRUPTED', 'The AI connection was interrupted.');
    }

    if (!complete || !matchedModel)
      throw failure('AI_RESPONSE_INCOMPLETE', 'The AI response ended unexpectedly.');
    // Never turn missing usage into zero-cost success or a refund.
    if (!usage)
      throw failure('AI_USAGE_MISSING', 'Usage information is pending from the AI service.');
    yield { type: 'usage', usage };
  }
}
