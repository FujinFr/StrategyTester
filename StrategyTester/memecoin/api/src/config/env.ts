// Env vars, validated once at startup (ConfigModule `validate`): a missing key crashes now, not later.
import type { LogLevel } from '@nestjs/common';
import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().default(3001),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  // not z.url(): a replica-set URI (mongodb://a:27017,b:27017/db) is not a valid WHATWG URL
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\/\S+$/, 'must be a mongodb:// or mongodb+srv:// URI'),
  ADMIN_API_TOKEN: z.string().min(32),
  HELIUS_WEBHOOK_AUTH_SECRET: z.string().min(32),
  /** Requests per minute and per IP, every route. */
  RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(120),
});

export type Env = z.infer<typeof EnvSchema>;

/** `validate` hook of ConfigModule: the returned object is what ConfigService serves. */
export function validateEnv(source: Record<string, unknown>): Env {
  return EnvSchema.parse(source);
}

const LOG_LEVELS: Record<Env['LOG_LEVEL'], LogLevel[]> = {
  debug: ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'],
  info: ['fatal', 'error', 'warn', 'log'],
  warn: ['fatal', 'error', 'warn'],
  error: ['fatal', 'error'],
};

/** Nest has its own level names ('log' is our 'info'): translate LOG_LEVEL for `app.useLogger`. */
export function nestLogLevels(level: Env['LOG_LEVEL']): LogLevel[] {
  return LOG_LEVELS[level];
}
