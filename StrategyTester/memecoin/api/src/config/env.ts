// Env vars validated once at startup with Zod (spec §17): a missing key crashes now, not later.
import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().default(3001),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  // not z.url(): a replica-set URI (mongodb://a:27017,b:27017/db) is not a valid WHATWG URL
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\/\S+$/, 'must be a mongodb:// or mongodb+srv:// URI'),
  ADMIN_API_TOKEN: z.string().min(32),
  HELIUS_WEBHOOK_AUTH_SECRET: z.string().min(32),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return EnvSchema.parse(source);
}
