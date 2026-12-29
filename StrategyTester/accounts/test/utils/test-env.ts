// The env every test app starts with. AppModule reads process.env when it is imported, so a test sets it first.
export const PUBLIC_URL = 'http://localhost:5173';

const OPTIONAL_KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'APPLE_CLIENT_ID', 'APPLE_CLIENT_SECRET', 'SMTP_URL', 'MAIL_FROM'];

export function useTestEnv(mongodbUri: string, overrides: Record<string, string> = {}): void {
  for (const key of OPTIONAL_KEYS) delete process.env[key];
  Object.assign(process.env, {
    MONGODB_URI: mongodbUri,
    LOG_LEVEL: 'error',
    AUTH_SECRET: 's'.repeat(32),
    PUBLIC_URL,
    // high enough that no functional test is ever throttled (http-security tests the limit)
    RATE_LIMIT_PER_MIN: '10000',
    ...overrides,
  });
}
