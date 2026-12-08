import { loadProviderConfig, type ProviderConfig } from '../providers/configuration.ts';
import { isKnownProvider, providerPresets } from '../providers/presets.ts';
import { AiGatewayProvider } from '../providers/gateway.ts';
import type { AiProvider } from '../providers/contracts.ts';
import type { VerifiedRateCard } from '../accounting/tokens.ts';
import type { ModelId } from '../models/catalog.ts';
import { toMicro } from '../credits/amounts.ts';

export type GenerationRuntime = {
  enabled: boolean;
  provider: AiProvider;
  config: ProviderConfig;
  rates: Partial<Record<ModelId, VerifiedRateCard>>;
};

export function loadGenerationRuntime(env: NodeJS.ProcessEnv = process.env): GenerationRuntime {
  const config = loadProviderConfig(env);
  const preset = isKnownProvider(config.provider) ? providerPresets[config.provider] : null;
  const rates: GenerationRuntime['rates'] = {};

  for (const [model, suffix] of [
    ['standard', 'STANDARD'],
    ['pro', 'PRO'],
    ['max', 'MAX'],
  ] as const) {
    const presetRate = preset?.models[model].rate;
    const input = env['AI_INPUT_USD_PER_MILLION_' + suffix]?.trim() || presetRate?.inputUsdPerMillion;
    const cached =
      env['AI_CACHED_INPUT_USD_PER_MILLION_' + suffix]?.trim() ||
      presetRate?.cachedInputUsdPerMillion;
    const output =
      env['AI_OUTPUT_USD_PER_MILLION_' + suffix]?.trim() || presetRate?.outputUsdPerMillion;
    const creditsPerUsd = env.AI_CREDITS_PER_USD?.trim() || preset?.creditsPerUsd;
    const verifiedAt = env.AI_PRICING_VERIFIED_AT?.trim() || presetRate?.verifiedAt;
    const pricingSource = env.AI_PRICING_SOURCE?.trim() || presetRate?.pricingSource;

    if (!input || !cached || !output || !creditsPerUsd || !verifiedAt || !pricingSource) continue;
    if (!Number.isFinite(Date.parse(verifiedAt)))
      throw new Error('AI_PRICING_VERIFIED_AT must be a valid date.');
    rates[model] = {
      inputUsdMicroPerMillion: toMicro(input),
      cachedInputUsdMicroPerMillion: toMicro(cached),
      outputUsdMicroPerMillion: toMicro(output),
      creditsMicroPerUsd: toMicro(creditsPerUsd),
      verifiedAt,
      pricingSource,
    };
  }

  return {
    enabled: env.AI_GENERATION_ENABLED === 'true',
    config,
    provider: new AiGatewayProvider(config),
    rates,
  };
}
