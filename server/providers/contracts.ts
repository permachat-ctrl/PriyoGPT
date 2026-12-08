import type { ModelId } from '../models/catalog.ts';

/** Input includes the entire billed context. Cached input is a subset, never extra input. */
export type TokenUsage = { inputTokens: number; cachedInputTokens: number; outputTokens: number };
export type ProviderEvent = { type: 'delta'; text: string } | { type: 'usage'; usage: TokenUsage };
export type ProviderRequest = {
  model: ModelId;
  messages: ReadonlyArray<{ role: 'user' | 'assistant'; content: string }>;
  /** A conservative bound calculated by the server tokenizer, never supplied by the browser. */
  inputTokenUpperBound: number;
  maximumOutputTokens: number;
  signal: AbortSignal;
};
export interface AiProvider {
  readonly configured: boolean;
  stream(request: ProviderRequest): AsyncIterable<ProviderEvent>;
}
