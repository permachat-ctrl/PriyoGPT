import { setTimeout } from 'node:timers/promises';
import { loadGenerationRuntime } from '../../server/generation/runtime.ts';
import { ProviderRejectedError } from '../../server/providers/errors.ts';

/** Synthetic rates and responses used only by tests. No .env, credentials or network calls. */
export function generationFixture() {
  const runtime = loadGenerationRuntime({
    AI_GENERATION_ENABLED: 'true',
    AI_API_KEY: 'test-only-key',
  });
  for (const id of ['standard', 'pro', 'max'] as const) {
    runtime.config.models[id].protocol = 'chat';
    runtime.config.models[id].contextTokens = 1000;
    runtime.config.models[id].outputTokens = 100;
    runtime.rates[id] = {
      verifiedAt: '2026-01-01',
      pricingSource: 'Synthetic test fixture; not real provider pricing',
      inputUsdMicroPerMillion: 2_000_000,
      cachedInputUsdMicroPerMillion: 500_000,
      outputUsdMicroPerMillion: 8_000_000,
      creditsMicroPerUsd: 1_000_000_000,
    };
  }
  const attempts = new Set<string>();
  runtime.provider = {
    configured: true,
    async *stream(request) {
      const input = request.messages.at(-1)!.content;
      if (input.startsWith('Fail once') && !attempts.has(input)) {
        attempts.add(input);
        throw new ProviderRejectedError(
          502,
          'AI_CONNECTION_FAILED',
          'The AI gateway could not be reached. Start the gateway and try again.',
        );
      }
      yield { type: 'delta', text: 'Test gateway response ' };
      if (input.startsWith('Slow fixture'))
        await setTimeout(5000, undefined, { signal: request.signal });
      yield { type: 'delta', text: 'for ' + request.model + '.' };
      yield { type: 'usage', usage: { inputTokens: 40, cachedInputTokens: 10, outputTokens: 9 } };
    },
  };
  return runtime;
}
