// The env every test module starts with: fake external URLs, the real native lib and rule schema.
import path from 'node:path';
import type { Env } from '../../src/config/env';
import { libPath } from './lib-path';

export const RULE_SCHEMA_PATH = path.resolve(__dirname, '../../../schema/strategy-rule.schema.json');

export const testEnv: Env = {
  PORT: 0,
  ENGINE_LIB_PATH: libPath(),
  ACCOUNTS_URL: 'http://accounts.test',
  CORS_ORIGIN: '',
  HYPERLIQUID_INFO_URL: 'https://hl.test/info',
  OLLAMA_URL: 'http://ollama.test:11434',
  OLLAMA_MODEL: 'test-model',
  STRATEGY_PARSE_TIMEOUT_SECONDS: 90,
  RULE_SCHEMA_PATH,
  // high enough that no functional test is ever throttled (http-security.e2e-spec.ts tests the limits)
  RATE_LIMIT_PER_MIN: 10_000,
  BACKTEST_RATE_LIMIT_PER_MIN: 10_000,
};
