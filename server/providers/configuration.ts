import type { ModelId } from '../models/catalog.ts';
import {
  isKnownProvider,
  providerPresets,
  type KnownProvider,
  type Protocol,
  type ProviderKind,
} from './presets.ts';

export type { Protocol, ProviderKind };
export type ProviderModel = {
  id: string;
  protocol: Protocol | null;
  contextTokens: number | null;
  outputTokens: number | null;
};
export type ProviderConfig = {
  provider: ProviderKind;
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
  models: Record<ModelId, ProviderModel>;
};

const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const supportedProtocols: Protocol[] = ['chat', 'responses', 'claude_native', 'gemini_native'];
const keyEnvCandidates: Array<{ envKey: string; inferredProvider: KnownProvider }> = [
  { envKey: 'OPENAI_API_KEY', inferredProvider: 'openai' },
  { envKey: 'ANTHROPIC_API_KEY', inferredProvider: 'anthropic' },
  { envKey: 'GEMINI_API_KEY', inferredProvider: 'gemini' },
  { envKey: 'GOOGLE_API_KEY', inferredProvider: 'gemini' },
  { envKey: 'OPENROUTER_API_KEY', inferredProvider: 'openrouter' },
  { envKey: 'GROQ_API_KEY', inferredProvider: 'groq' },
];

function inferProviderFromKey(apiKey: string): ProviderKind {
  if (apiKey.startsWith('sk-ant-')) return 'anthropic';
  if (apiKey.startsWith('AIza')) return 'gemini';
  if (apiKey.startsWith('sk-or-v1-')) return 'openrouter';
  if (apiKey.startsWith('gsk_')) return 'groq';
  if (apiKey.startsWith('sk-')) return 'openai';
  return 'unconfigured';
}

function resolveApiKeyAndProvider(env: NodeJS.ProcessEnv): {
  apiKey: string;
  provider: ProviderKind;
} {
  let apiKey = env.AI_API_KEY?.trim() || '';
  let inferredFromEnv: ProviderKind = apiKey ? inferProviderFromKey(apiKey) : 'unconfigured';

  if (!apiKey) {
    for (const candidate of keyEnvCandidates) {
      const value = env[candidate.envKey]?.trim();
      if (value) {
        apiKey = value;
        inferredFromEnv = candidate.inferredProvider;
        break;
      }
    }
  }

  const explicit = env.AI_PROVIDER?.trim().toLowerCase();
  if (explicit) {
    if (explicit === 'custom' || explicit === 'openai_compatible') {
      return { apiKey, provider: 'openai_compatible' };
    }
    if (!isKnownProvider(explicit)) {
      throw new Error(
        `Unsupported AI_PROVIDER "${explicit}". Use openai, anthropic, gemini, openrouter, groq, or openai_compatible.`,
      );
    }
    return { apiKey, provider: explicit };
  }

  if (inferredFromEnv !== 'unconfigured') {
    return { apiKey, provider: inferredFromEnv };
  }

  if (env.AI_BASE_URL?.trim()) {
    return { apiKey, provider: 'openai_compatible' };
  }

  return { apiKey, provider: 'unconfigured' };
}

function validateBaseUrl(rawUrl: string): string {
  const base = new URL(rawUrl);
  const isLoopback = loopbackHosts.has(base.hostname.toLowerCase());
  const allowedProtocol = base.protocol === 'https:' || (isLoopback && base.protocol === 'http:');
  if (!allowedProtocol || base.username || base.password || base.search || base.hash) {
    throw new Error(
      'AI_BASE_URL must be an HTTPS URL (or loopback HTTP URL) without credentials or query parameters.',
    );
  }
  return base.href.replace(/\/$/, '');
}

/** Server-only configuration supporting standard AI API keys and explicit overrides. */
export function loadProviderConfig(env: NodeJS.ProcessEnv = process.env): ProviderConfig {
  const { apiKey, provider } = resolveApiKeyAndProvider(env);
  const preset = isKnownProvider(provider) ? providerPresets[provider] : null;
  const defaultBaseUrl = preset?.baseUrl || 'https://api.openai.com/v1';
  const baseUrl = validateBaseUrl(env.AI_BASE_URL?.trim() || defaultBaseUrl);

  const positive = (value: string | undefined): number | null => {
    if (!value) return null;
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) <= 0)
      throw new Error('Provider token limits must be positive integers.');
    return Number(value);
  };

  const buildModel = (tier: ModelId, suffix: string): ProviderModel => {
    const presetModel = preset?.models[tier];
    const rawProtocol = env['AI_PROTOCOL_' + suffix]?.trim() || null;
    if (rawProtocol !== null && !supportedProtocols.includes(rawProtocol as Protocol)) {
      throw new Error('Unsupported provider protocol.');
    }
    const protocol = (rawProtocol as Protocol | null) ?? presetModel?.protocol ?? null;
    const contextTokens =
      positive(env['AI_CONTEXT_TOKENS_' + suffix]) ?? presetModel?.contextTokens ?? null;
    const outputTokens =
      positive(env['AI_OUTPUT_TOKENS_' + suffix]) ?? presetModel?.outputTokens ?? null;
    const id = env['AI_MODEL_' + suffix]?.trim() || presetModel?.id || '';
    return { id, protocol, contextTokens, outputTokens };
  };

  const timeoutMs = positive(env.AI_REQUEST_TIMEOUT_MS) || 60000;
  if (timeoutMs > 300000) throw new Error('AI request timeout must not exceed five minutes.');

  return {
    provider,
    baseUrl,
    apiKey,
    timeoutMs,
    models: {
      standard: buildModel('standard', 'STANDARD'),
      pro: buildModel('pro', 'PRO'),
      max: buildModel('max', 'MAX'),
    },
  };
}
