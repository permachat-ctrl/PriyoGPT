import type { ModelId } from '../models/catalog.ts';

export type Protocol = 'chat' | 'responses' | 'claude_native' | 'gemini_native';
export type KnownProvider = 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'groq';
export type ProviderKind = KnownProvider | 'openai_compatible' | 'unconfigured';

export type PresetModel = {
  id: string;
  protocol: Protocol;
  contextTokens: number;
  outputTokens: number;
  rate: {
    inputUsdPerMillion: string;
    cachedInputUsdPerMillion: string;
    outputUsdPerMillion: string;
    pricingSource: string;
    verifiedAt: string;
  };
};

export type ProviderPreset = {
  baseUrl: string;
  creditsPerUsd: string;
  models: Record<ModelId, PresetModel>;
};

export const providerPresets: Record<KnownProvider, ProviderPreset> = {
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    creditsPerUsd: '100',
    models: {
      standard: {
        id: 'gpt-4o-mini',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '0.15',
          cachedInputUsdPerMillion: '0.075',
          outputUsdPerMillion: '0.60',
          pricingSource: 'OpenAI API published pricing (gpt-4o-mini)',
          verifiedAt: '2026-12-07',
        },
      },
      pro: {
        id: 'gpt-4.1-mini',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '0.40',
          cachedInputUsdPerMillion: '0.10',
          outputUsdPerMillion: '1.60',
          pricingSource: 'OpenAI API published pricing (gpt-4.1-mini)',
          verifiedAt: '2026-12-07',
        },
      },
      max: {
        id: 'gpt-4.1',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '2.00',
          cachedInputUsdPerMillion: '0.50',
          outputUsdPerMillion: '8.00',
          pricingSource: 'OpenAI API published pricing (gpt-4.1)',
          verifiedAt: '2026-12-07',
        },
      },
    },
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com/v1',
    creditsPerUsd: '100',
    models: {
      standard: {
        id: 'claude-haiku-4-5',
        protocol: 'claude_native',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '1.00',
          cachedInputUsdPerMillion: '0.10',
          outputUsdPerMillion: '5.00',
          pricingSource: 'Anthropic API published pricing (claude-haiku-4-5)',
          verifiedAt: '2026-12-07',
        },
      },
      pro: {
        id: 'claude-sonnet-4-5',
        protocol: 'claude_native',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '3.00',
          cachedInputUsdPerMillion: '0.30',
          outputUsdPerMillion: '15.00',
          pricingSource: 'Anthropic API published pricing (claude-sonnet-4-5)',
          verifiedAt: '2026-12-07',
        },
      },
      max: {
        id: 'claude-opus-4-5',
        protocol: 'claude_native',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '5.00',
          cachedInputUsdPerMillion: '0.50',
          outputUsdPerMillion: '25.00',
          pricingSource: 'Anthropic API published pricing (claude-opus-4-5)',
          verifiedAt: '2026-12-07',
        },
      },
    },
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    creditsPerUsd: '100',
    models: {
      standard: {
        id: 'gemini-3.8-flash',
        protocol: 'gemini_native',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '0.75',
          cachedInputUsdPerMillion: '0.075',
          outputUsdPerMillion: '3.75',
          pricingSource: 'Google AI Studio Gemini API published pricing (gemini-3.8-flash)',
          verifiedAt: '2026-12-07',
        },
      },
      pro: {
        id: 'gemini-4-hydrogen',
        protocol: 'gemini_native',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '1.50',
          cachedInputUsdPerMillion: '0.075',
          outputUsdPerMillion: '7.50',
          pricingSource: 'Google AI Studio Gemini API published pricing (gemini-4-hydrogen)',
          verifiedAt: '2026-12-07',
        },
      },
      max: {
        id: 'gemini-4-carbon',
        protocol: 'gemini_native',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '4.00',
          cachedInputUsdPerMillion: '0.20',
          outputUsdPerMillion: '20.00',
          pricingSource: 'Google AI Studio Gemini API published pricing (gemini-4-carbon)',
          verifiedAt: '2026-12-07',
        },
      },
    },
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    creditsPerUsd: '100',
    models: {
      standard: {
        id: 'openai/gpt-4o-mini',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '0.15',
          cachedInputUsdPerMillion: '0.075',
          outputUsdPerMillion: '0.60',
          pricingSource: 'OpenRouter / OpenAI published pricing (openai/gpt-4o-mini)',
          verifiedAt: '2026-12-07',
        },
      },
      pro: {
        id: 'anthropic/claude-sonnet-4.5',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '3.00',
          cachedInputUsdPerMillion: '0.30',
          outputUsdPerMillion: '15.00',
          pricingSource: 'OpenRouter / Anthropic published pricing (anthropic/claude-sonnet-4.5)',
          verifiedAt: '2026-12-07',
        },
      },
      max: {
        id: 'openai/gpt-4.1',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '2.00',
          cachedInputUsdPerMillion: '0.50',
          outputUsdPerMillion: '8.00',
          pricingSource: 'OpenRouter / OpenAI published pricing (openai/gpt-4.1)',
          verifiedAt: '2026-12-07',
        },
      },
    },
  },
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    creditsPerUsd: '100',
    models: {
      standard: {
        id: 'openai/gpt-oss-20b',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '0.17',
          cachedInputUsdPerMillion: '0.085',
          outputUsdPerMillion: '0.36',
          pricingSource: 'Groq published pricing (openai/gpt-oss-20b)',
          verifiedAt: '2026-12-07',
        },
      },
      pro: {
        id: 'openai/gpt-oss-120b',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '0.33',
          cachedInputUsdPerMillion: '0.17',
          outputUsdPerMillion: '0.71',
          pricingSource: 'Groq published pricing (openai/gpt-oss-120b)',
          verifiedAt: '2026-12-07',
        },
      },
      max: {
        id: 'openai/gpt-oss-120b',
        protocol: 'chat',
        contextTokens: 32768,
        outputTokens: 4096,
        rate: {
          inputUsdPerMillion: '0.33',
          cachedInputUsdPerMillion: '0.17',
          outputUsdPerMillion: '0.71',
          pricingSource: 'Groq published pricing (openai/gpt-oss-120b)',
          verifiedAt: '2026-12-07',
        },
      },
    },
  },
};

export function isKnownProvider(value: string): value is KnownProvider {
  return value in providerPresets;
}
