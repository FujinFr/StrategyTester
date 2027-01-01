// The env every test app starts with. AppModule.forRoot() reads process.env when it is called, so a
// test sets it first (the secrets only have to be long enough: the routes that use them are not written yet).
export function useTestEnv(mongodbUri: string, overrides: Record<string, string> = {}): void {
  Object.assign(process.env, {
    MONGODB_URI: mongodbUri,
    LOG_LEVEL: 'error',
    ADMIN_API_TOKEN: 'a'.repeat(32),
    HELIUS_WEBHOOK_AUTH_SECRET: 'b'.repeat(32),
    // high enough that no functional test is ever throttled (http-security tests the limit)
    RATE_LIMIT_PER_MIN: '10000',
    OUTSIDE_RATE_LIMIT_PER_MIN: '10000',
    ...overrides,
  });
}
