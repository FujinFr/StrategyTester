// Env vars, validated once at startup: a missing key crashes now, not on the first request.
import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().default(8080),
  ENGINE_LIB_PATH: z.string().min(1),
  HYPERLIQUID_INFO_URL: z.url({ protocol: /^https$/ }),
  /**
   * Optional: keeps the funding history and records the open interest. Without it, both live in memory or not at all.
   * The database must be named: MongoDB would write in `test` otherwise. Not z.url(): a replica-set URI is not a valid WHATWG URL.
   */
  MONGODB_URI: z.string().trim().optional().transform((text) => (text === '' ? undefined : text))
    .refine((uri) => uri === undefined || /^mongodb(\+srv)?:\/\/[^\s/]+\/[^\s/?]+(\?\S*)?$/.test(uri), 'must be a mongodb:// or mongodb+srv:// URI that names its database'),
  OLLAMA_URL: z.url({ protocol: /^https?$/ }),
  OLLAMA_MODEL: z.string().min(1),
  RULE_SCHEMA_PATH: z.string().min(1),
  /** The accounts service: it says whether the cookie of a request is a valid session. An origin: a path would be ignored. */
  ACCOUNTS_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3002'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  /** Requests per minute and per IP, every route. */
  RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(120),
  /** Backtests per minute and per IP (CPU-bound: each one takes an engine thread). */
  BACKTEST_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(10),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return EnvSchema.parse(source);
}
