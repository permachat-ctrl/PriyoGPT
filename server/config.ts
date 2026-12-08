import { resolve } from 'node:path';
import { toMicro } from './credits/amounts.ts';
import type { ModelId } from './models/catalog.ts';

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

export type Config = {
  production: boolean;
  host: string;
  port: number;
  origin: string;
  trustProxy: boolean | number | string[];
  serveStatic: boolean;
  staticDir: string;
  logLevel: LogLevel;
  databasePath: string;
  databaseUrl: string | null;
  databaseAuthToken: string | null;
  registrationEnabled: boolean;
  apiRequestsPerMinute: number;
  sessionLifetimeMs: number;
  sessionIdleMs: number;
  initialCredits: number;
  dailyCredits: number;
  monthlyCredits: number;
  globalMonthlyUsd: number;
  modelLimits: Record<ModelId, { daily: number; monthly: number }>;
};

function parseTrustProxy(value: string | undefined): boolean | number | string[] {
  if (!value || value === 'false') return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    if (hops >= 0 && hops <= 20) return hops;
    throw new Error('Invalid TRUST_PROXY.');
  }
  const list = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (list.length === 0) throw new Error('Invalid TRUST_PROXY.');
  return list;
}

const logLevels: ReadonlySet<LogLevel> = new Set([
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
]);

function parseLogLevel(value: string | undefined): LogLevel {
  if (!value) return 'silent';
  if (logLevels.has(value as LogLevel)) return value as LogLevel;
  throw new Error('Invalid LOG_LEVEL.');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  if (production && !env.PUBLIC_ORIGIN) throw new Error('PUBLIC_ORIGIN is required in production.');
  const origin = new URL(env.PUBLIC_ORIGIN || 'http://127.0.0.1:5173');
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash)
    throw new Error('PUBLIC_ORIGIN must contain only a scheme and host.');
  if (production && origin.protocol !== 'https:') throw new Error('Production requires HTTPS.');
  if (!['http:', 'https:'].includes(origin.protocol))
    throw new Error('Unsupported origin protocol.');
  const amount = (key: string, fallback: string) => toMicro(env[key] || fallback);
  const dailyCredits = amount('DAILY_CREDIT_LIMIT', '200');
  const monthlyCredits = amount('MONTHLY_CREDIT_LIMIT', '1000');
  const port = Number(env.PORT || 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  const apiRequestsPerMinute = Number(env.API_REQUESTS_PER_MINUTE || 120);
  if (
    !Number.isSafeInteger(apiRequestsPerMinute) ||
    apiRequestsPerMinute < 1 ||
    apiRequestsPerMinute > 100000
  )
    throw new Error('Invalid API_REQUESTS_PER_MINUTE.');
  const modelLimits = Object.fromEntries(
    ['standard', 'pro', 'max'].map((id) => [
      id,
      {
        daily: env[id.toUpperCase() + '_DAILY_CREDIT_LIMIT']
          ? toMicro(env[id.toUpperCase() + '_DAILY_CREDIT_LIMIT']!)
          : dailyCredits,
        monthly: env[id.toUpperCase() + '_MONTHLY_CREDIT_LIMIT']
          ? toMicro(env[id.toUpperCase() + '_MONTHLY_CREDIT_LIMIT']!)
          : monthlyCredits,
      },
    ]),
  ) as Config['modelLimits'];
  const rawDatabaseUrl =
    env.TURSO_DATABASE_URL?.trim() || env.LIBSQL_URL?.trim() || env.DATABASE_URL?.trim() || '';
  if (rawDatabaseUrl) {
    const dbUrl = new URL(rawDatabaseUrl);
    if (!['libsql:', 'https:', 'http:'].includes(dbUrl.protocol))
      throw new Error('Unsupported database URL protocol.');
  }
  const databaseAuthToken = env.TURSO_AUTH_TOKEN?.trim() || env.LIBSQL_AUTH_TOKEN?.trim() || null;
  return {
    production,
    host: env.HOST || '127.0.0.1',
    port,
    origin: origin.origin,
    trustProxy: parseTrustProxy(env.TRUST_PROXY?.trim()),
    serveStatic:
      env.SERVE_STATIC === 'true' ? true : env.SERVE_STATIC === 'false' ? false : production,
    staticDir: resolve(env.STATIC_DIR || 'dist'),
    logLevel: parseLogLevel(env.LOG_LEVEL?.trim()),
    databasePath: resolve(env.DATABASE_PATH || '.data/priyogpt.sqlite'),
    databaseUrl: rawDatabaseUrl || null,
    databaseAuthToken,
    registrationEnabled: env.REGISTRATION_ENABLED !== 'false',
    apiRequestsPerMinute,
    sessionLifetimeMs: 7 * 24 * 60 * 60 * 1000,
    sessionIdleMs: 24 * 60 * 60 * 1000,
    initialCredits: amount('INITIAL_CREDITS', '1000'),
    dailyCredits,
    monthlyCredits,
    globalMonthlyUsd: amount('GLOBAL_MONTHLY_USD_LIMIT', '10'),
    modelLimits,
  };
}
