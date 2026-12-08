import { ceilDivide, safeInteger } from '../credits/amounts.ts';
import type { TokenUsage } from '../providers/contracts.ts';
import { models, type ModelId } from '../models/catalog.ts';

/** Populated only after verifying the provider's rates and choosing a credit conversion. */
export type VerifiedRateCard = {
  verifiedAt: string;
  pricingSource: string;
  inputUsdMicroPerMillion: number;
  cachedInputUsdMicroPerMillion: number;
  outputUsdMicroPerMillion: number;
  creditsMicroPerUsd: number;
};

export function quoteTokens(model: ModelId, usage: TokenUsage, rate: VerifiedRateCard) {
  for (const value of [
    ...Object.values(usage),
    rate.inputUsdMicroPerMillion,
    rate.cachedInputUsdMicroPerMillion,
    rate.outputUsdMicroPerMillion,
    rate.creditsMicroPerUsd,
  ]) {
    if (!Number.isSafeInteger(value) || value < 0)
      throw new RangeError('Invalid token count or rate.');
  }
  if (
    !rate.verifiedAt ||
    !Number.isFinite(Date.parse(rate.verifiedAt)) ||
    !rate.pricingSource ||
    rate.creditsMicroPerUsd <= 0
  )
    throw new Error('Verified pricing and a credit conversion are required.');
  if (usage.cachedInputTokens > usage.inputTokens)
    throw new RangeError('Cached tokens exceed input tokens.');
  const weighted =
    BigInt(usage.inputTokens - usage.cachedInputTokens) * BigInt(rate.inputUsdMicroPerMillion) +
    BigInt(usage.cachedInputTokens) * BigInt(rate.cachedInputUsdMicroPerMillion) +
    BigInt(usage.outputTokens) * BigInt(rate.outputUsdMicroPerMillion);
  const multiplier = models.find((item) => item.id === model)?.multiplier;
  if (!multiplier) throw new RangeError('Unknown model.');
  // Round once at the final unit boundary. Credit multipliers never inflate actual USD cost.
  return {
    usdMicro: safeInteger(ceilDivide(weighted, 1_000_000n)),
    creditsMicro: safeInteger(
      ceilDivide(
        weighted * BigInt(rate.creditsMicroPerUsd) * BigInt(multiplier),
        1_000_000_000_000n,
      ),
    ),
  };
}
