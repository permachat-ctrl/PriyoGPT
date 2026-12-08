import type { ChatMessage } from './types.ts';
import { serverEvents } from '../../shared/sse.ts';

export type ChatRequest = {
  conversationId: string;
  messages: readonly ChatMessage[];
  model?: 'standard' | 'pro' | 'max';
  signal: AbortSignal;
};

export type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'title'; title: string }
  | { type: 'done' };

/** Browser-facing streaming contract; provider credentials and routing stay on the server. */
export interface ChatClient {
  readonly configured: boolean;
  stream(request: ChatRequest): AsyncIterable<ChatEvent>;
}

export class ChatRequestError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export const chatClient: ChatClient = {
  configured: true,
  async *stream(request) {
    const latest = request.messages.at(-1);
    if (!latest || latest.role !== 'user')
      throw new ChatRequestError('INVALID_MESSAGE', 'Enter a message before sending.');
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(310000)]);
    let response: Response;
    try {
      const session = await fetch('/api/auth/session', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
      });
      if (!session.ok)
        throw new ChatRequestError(
          'BACKEND_UNAVAILABLE',
          'The chat server could not be reached. Please try again.',
        );
      const identity = (await session.json()) as { csrfToken: string | null };
      response = await fetch('/api/generate', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
        headers: {
          'Content-Type': 'application/json',
          ...(identity.csrfToken ? { 'X-CSRF-Token': identity.csrfToken } : {}),
        },
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          conversationId: request.conversationId,
          model: request.model || 'standard',
          message: { id: latest.id, content: latest.content },
        }),
      });
    } catch (error) {
      request.signal.throwIfAborted();
      if (error instanceof ChatRequestError) throw error;
      throw new ChatRequestError(
        'BACKEND_UNAVAILABLE',
        'The chat server could not be reached. Please try again.',
      );
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('priyogpt:usage-updated'));
      throw new ChatRequestError(
        body?.error?.code || 'AI_REQUEST_FAILED',
        body?.error?.message || 'The AI request could not be completed. Please try again.',
      );
    }
    if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream'))
      throw new ChatRequestError(
        'AI_STREAM_INVALID',
        'The chat server returned an unsupported response.',
      );
    try {
      for await (const event of serverEvents(response.body, signal)) {
        const message = JSON.parse(event.data) as {
          type: string;
          text?: string;
          title?: string;
          code?: string;
          message?: string;
        };
        if (message.type === 'error')
          throw new ChatRequestError(
            message.code || 'AI_REQUEST_FAILED',
            message.message || 'The AI response was interrupted.',
          );
        if (message.type === 'title' && typeof message.title === 'string')
          yield { type: 'title', title: message.title };
        if (message.type === 'delta' && typeof message.text === 'string')
          yield { type: 'delta', text: message.text };
        if (message.type === 'done') {
          yield { type: 'done' };
          return;
        }
      }
      throw new ChatRequestError(
        'AI_STREAM_INTERRUPTED',
        'The connection ended before the response finished. Please try again.',
      );
    } finally {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('priyogpt:usage-updated'));
    }
  },
};
