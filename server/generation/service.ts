import { randomUUID } from 'node:crypto';
import type { Database } from '../db/database.ts';
import type { GenerationRuntime } from './runtime.ts';
import { CreditService } from '../credits/service.ts';
import { quoteTokens } from '../accounting/tokens.ts';
import { ApiError, notFound } from '../errors.ts';
import { ProviderRejectedError } from '../providers/errors.ts';
import type { ModelId } from '../models/catalog.ts';
import type { TokenUsage } from '../providers/contracts.ts';
import { deriveTopicTitle } from '../../shared/topic-title.ts';

export type GenerateInput = {
  requestId: string;
  conversationId: string;
  model: ModelId;
  message: { id: string; content: string };
};
type Job = {
  id: string;
  user_id: string;
  conversation_id: string;
  message_id: string;
  model: ModelId;
  reservation_id: string;
  assistant_id: string | null;
  state: string;
};
type Message = { id: string; role: 'user' | 'assistant'; content: string };
type Summary = Awaited<ReturnType<CreditService['summary']>>;
export type GenerationEvent =
  | { type: 'delta'; text: string }
  | { type: 'title'; title: string }
  | { type: 'usage'; usage: Summary }
  | { type: 'done' };

export class GenerationService {
  private db: Database;
  private credits: CreditService;
  private runtime: GenerationRuntime;
  private now: () => number;
  constructor(db: Database, credits: CreditService, runtime: GenerationRuntime, now: () => number) {
    this.db = db;
    this.credits = credits;
    this.runtime = runtime;
    this.now = now;
  }

  async *stream(
    userId: string,
    input: GenerateInput,
    signal: AbortSignal,
  ): AsyncGenerator<GenerationEvent> {
    if (!this.runtime.enabled)
      throw new ApiError(
        503,
        'AI_DISABLED',
        'AI requests are currently turned off by the administrator.',
      );
    signal.throwIfAborted();
    const model = this.runtime.config.models[input.model];
    if (!this.runtime.config.apiKey)
      throw new ApiError(503, 'AI_KEY_REQUIRED', 'The AI gateway needs a server API key.');
    if (!model.protocol || !model.contextTokens || !model.outputTokens)
      throw new ApiError(
        503,
        'AI_MODEL_CONFIGURATION_REQUIRED',
        'AI requests are enabled, but this model still needs its gateway protocol and token limits configured.',
      );
    if (model.outputTokens >= model.contextTokens)
      throw new ApiError(
        503,
        'AI_MODEL_CONFIGURATION_REQUIRED',
        'The model’s configured output limit must be smaller than its context limit.',
      );
    const rate = this.runtime.rates[input.model];
    if (!rate)
      throw new ApiError(
        503,
        'AI_PRICING_REQUIRED',
        'AI requests are enabled, but provider pricing must be configured before credits can be reserved.',
      );
    if (!input.message.content.trim())
      throw new ApiError(400, 'EMPTY_MESSAGE', 'Enter a message first.');
    // Reserve the full configured context rather than guessing a tokenizer for an unverified gateway.
    // The greater input/cache price also covers providers whose cached input is more expensive.
    const maximum = quoteTokens(
      input.model,
      { inputTokens: model.contextTokens, cachedInputTokens: 0, outputTokens: model.outputTokens },
      {
        ...rate,
        inputUsdMicroPerMillion: Math.max(
          rate.inputUsdMicroPerMillion,
          rate.cachedInputUsdMicroPerMillion,
        ),
      },
    );
    if (maximum.creditsMicro === 0 || maximum.usdMicro === 0)
      throw new ApiError(
        503,
        'AI_PRICING_REQUIRED',
        'Configure positive provider pricing and a credit conversion before generating.',
      );

    const prepared = await this.db.transaction(async () => {
      const existing = await this.db.get<Job>(
        'SELECT * FROM generation_jobs WHERE id=?',
        input.requestId,
      );
      if (existing) {
        if (existing.user_id !== userId) throw notFound();
        const message = await this.db.get<Message>(
          'SELECT id,role,content FROM messages WHERE id=?',
          existing.message_id,
        );
        if (
          existing.conversation_id !== input.conversationId ||
          existing.model !== input.model ||
          existing.message_id !== input.message.id ||
          message?.content !== input.message.content
        )
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'This request reference has already been used.',
          );
        if (existing.state !== 'completed')
          throw new ApiError(
            409,
            'AI_REQUEST_EXISTS',
            'This request has already been attempted. Use Try again for a new attempt after any pending usage is resolved.',
          );
        const answer = await this.db.get<{ content: string }>(
          'SELECT content FROM messages WHERE id=?',
          existing.assistant_id!,
        );
        if (!answer) throw notFound();
        return {
          replay: answer.content,
          reservation: existing.reservation_id,
          messages: [] as Message[],
        };
      }
      const conversation = await this.db.get<{
        user_id: string;
        title: string;
        custom_title: number;
      }>('SELECT user_id,title,custom_title FROM conversations WHERE id=?', input.conversationId);
      if (conversation && conversation.user_id !== userId) throw notFound();
      if (
        await this.db.get(
          "SELECT id FROM generation_jobs WHERE conversation_id=? AND state IN ('running','pending')",
          input.conversationId,
        )
      )
        throw new ApiError(
          409,
          'AI_REQUEST_PENDING',
          'The previous request is still running or its usage needs review. Please wait before retrying.',
        );
      if (!conversation)
        await this.db.run(
          'INSERT INTO conversations(id,user_id,title,model,created_at,updated_at,custom_title) VALUES(?,?,?,?,?,?,0)',
          input.conversationId,
          userId,
          deriveTopicTitle([{ role: 'user', content: input.message.content }]),
          input.model,
          this.now(),
          this.now(),
        );
      const existingMessage = await this.db.get<Message & { conversation_id: string }>(
        'SELECT * FROM messages WHERE id=?',
        input.message.id,
      );
      if (existingMessage) {
        if (
          existingMessage.conversation_id !== input.conversationId ||
          existingMessage.role !== 'user' ||
          existingMessage.content !== input.message.content
        )
          throw new ApiError(
            409,
            'MESSAGE_CONFLICT',
            'This message reference has already been used.',
          );
        const last = await this.db.get<{ id: string }>(
          'SELECT id FROM messages WHERE conversation_id=? ORDER BY sequence DESC LIMIT 1',
          input.conversationId,
        );
        if (last?.id !== input.message.id)
          throw new ApiError(
            409,
            'MESSAGE_CONFLICT',
            'Only the latest unanswered message can be retried.',
          );
      } else {
        const next = (await this.db.get<{ n: number }>(
          'SELECT COALESCE(MAX(sequence),0)+1 AS n FROM messages WHERE conversation_id=?',
          input.conversationId,
        ))!.n;
        await this.db.run(
          "INSERT INTO messages(id,conversation_id,sequence,role,content,created_at) VALUES(?,?,?,'user',?,?)",
          input.message.id,
          input.conversationId,
          next,
          input.message.content,
          this.now(),
        );
      }
      const messages = await this.db.all<Message>(
        'SELECT id,role,content FROM messages WHERE conversation_id=? ORDER BY sequence',
        input.conversationId,
      );
      if (Buffer.byteLength(JSON.stringify(messages)) > 1024 * 1024)
        throw new ApiError(
          400,
          'AI_CONTEXT_LIMIT',
          'This conversation is too large. Please start a new chat.',
        );
      const reservation = await this.credits.reserve(
        userId,
        input.model,
        maximum.creditsMicro,
        maximum.usdMicro,
        input.requestId,
      );
      await this.db.run(
        'INSERT INTO generation_jobs(id,user_id,conversation_id,message_id,model,reservation_id,state,created_at) VALUES(?,?,?,?,?,?,?,?)',
        input.requestId,
        userId,
        input.conversationId,
        input.message.id,
        input.model,
        reservation,
        'running',
        this.now(),
      );
      await this.db.run(
        'UPDATE conversations SET model=?,updated_at=? WHERE id=?',
        input.model,
        this.now(),
        input.conversationId,
      );
      return {
        replay: null,
        reservation,
        messages,
        customTitle: conversation?.custom_title === 1,
        currentTitle: conversation?.title ?? null,
      };
    });
    if (prepared.replay !== null) {
      yield { type: 'delta', text: prepared.replay };
      yield { type: 'usage', usage: await this.credits.summary(userId) };
      yield { type: 'done' };
      return;
    }
    let usage: TokenUsage | null = null;
    let content = '';
    let settled = false;
    let failure: unknown;
    try {
      for await (const event of this.runtime.provider.stream({
        model: input.model,
        messages: prepared.messages.map(({ role, content }) => ({ role, content })),
        maximumOutputTokens: model.outputTokens,
        inputTokenUpperBound: model.contextTokens - model.outputTokens,
        signal,
      })) {
        if (event.type === 'usage') usage = event.usage;
        else {
          content += event.text;
          if (content.length > 2_000_000)
            throw new ApiError(
              502,
              'AI_RESPONSE_TOO_LARGE',
              'The AI response exceeded the supported length.',
            );
          yield event;
        }
      }
      if (!usage)
        throw new ApiError(
          502,
          'AI_USAGE_MISSING',
          'The gateway did not return usage information. This request needs review.',
        );
      await this.credits.reconcile(
        prepared.reservation,
        quoteTokens(input.model, usage, rate),
        usage,
      );
      let updatedTitle: string | null = null;
      await this.db.transaction(async () => {
        const assistantId = content ? randomUUID() : null;
        if (assistantId) {
          const next = (await this.db.get<{ n: number }>(
            'SELECT COALESCE(MAX(sequence),0)+1 AS n FROM messages WHERE conversation_id=?',
            input.conversationId,
          ))!.n;
          await this.db.run(
            "INSERT INTO messages(id,conversation_id,sequence,role,content,model,created_at) VALUES(?,?,?,'assistant',?,?,?)",
            assistantId,
            input.conversationId,
            next,
            content,
            input.model,
            this.now(),
          );
        }
        await this.db.run(
          'UPDATE generation_jobs SET state=?,assistant_id=? WHERE id=?',
          content ? 'completed' : 'failed',
          assistantId,
          input.requestId,
        );
        if (content && !prepared.customTitle) {
          const derived = deriveTopicTitle([...prepared.messages, { role: 'assistant', content }]);
          if (derived && derived !== prepared.currentTitle) updatedTitle = derived;
        }
        await this.db.run(
          'UPDATE conversations SET title=COALESCE(?,title),updated_at=? WHERE id=?',
          updatedTitle,
          this.now(),
          input.conversationId,
        );
      });
      settled = true;
      if (!content)
        throw new ApiError(502, 'AI_EMPTY_RESPONSE', 'The gateway returned no response text.');
      if (updatedTitle) yield { type: 'title', title: updatedTitle };
      yield { type: 'usage', usage: await this.credits.summary(userId) };
      yield { type: 'done' };
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      if (!settled) {
        if (failure instanceof ProviderRejectedError) {
          await this.db.transaction(async () => {
            await this.credits.refundConfirmedUnbilled(prepared.reservation);
            await this.db.run(
              "UPDATE generation_jobs SET state='failed' WHERE id=?",
              input.requestId,
            );
          });
        } else {
          // Includes disconnects, cancellation and generator.return(): never silently release unknown charges.
          await this.db.transaction(async () => {
            await this.credits.markPending(prepared.reservation);
            await this.db.run(
              "UPDATE generation_jobs SET state='pending' WHERE id=?",
              input.requestId,
            );
          });
        }
      }
    }
  }
}
