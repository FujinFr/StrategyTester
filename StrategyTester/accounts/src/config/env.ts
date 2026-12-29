// Env vars, validated once at startup (ConfigModule `validate`): a missing key crashes now, not later.
import type { LogLevel } from '@nestjs/common';
import { z } from 'zod';

// `KEY=` in a .env file is an empty string: it means "not set"
const optionalText = z.string().trim().optional().transform((value) => (value === '' ? undefined : value));

const EnvSchema = z.object({
  PORT: z.coerce.number().int().default(3002),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  // not z.url(): a replica-set URI (mongodb://a:27017,b:27017/db) is not a valid WHATWG URL
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\/\S+$/, 'must be a mongodb:// or mongodb+srv:// URI'),
  /** Signs the session cookies: changing it signs everybody out. */
  AUTH_SECRET: z.string().min(32),
  /** Address of the front, as typed in the browser: base of the OAuth callbacks and of the links sent by e-mail. */
  PUBLIC_URL: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin).default('http://localhost:5173'),
  /** Requests per minute and per IP, every route outside /auth (Better Auth has its own limits). */
  RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(120),
  /** Reverse proxies of ours in front of this service; 0 = X-Forwarded-For is ignored. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  GOOGLE_CLIENT_ID: optionalText,
  GOOGLE_CLIENT_SECRET: optionalText,
  APPLE_CLIENT_ID: optionalText,
  /** The JWT signed with the .p8 key; Apple refuses one valid for more than 6 months. */
  APPLE_CLIENT_SECRET: optionalText,
  /** smtp(s)://user:password@host:port. Without it: no address check, no "forgotten password". */
  SMTP_URL: optionalText.pipe(z.url({ protocol: /^smtps?$/ }).optional()),
  MAIL_FROM: optionalText,
})
  .refine((env) => (env.GOOGLE_CLIENT_ID === undefined) === (env.GOOGLE_CLIENT_SECRET === undefined), 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET go together')
  .refine((env) => (env.APPLE_CLIENT_ID === undefined) === (env.APPLE_CLIENT_SECRET === undefined), 'APPLE_CLIENT_ID and APPLE_CLIENT_SECRET go together')
  .refine((env) => (env.SMTP_URL === undefined) === (env.MAIL_FROM === undefined), 'SMTP_URL and MAIL_FROM go together');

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
