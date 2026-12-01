// Env vars, validated once at startup: a missing key crashes now, not on the first request.
import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().default(8080),
  ENGINE_LIB_PATH: z.string().min(1),
  HYPERLIQUID_INFO_URL: z.url({ protocol: /^https$/ }),
  OLLAMA_URL: z.url({ protocol: /^https?$/ }),
  OLLAMA_MODEL: z.string().min(1),
  RULE_SCHEMA_PATH: z.string().min(1),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return EnvSchema.parse(source);
}
