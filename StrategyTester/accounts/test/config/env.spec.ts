import { validateEnv } from '../../src/config/env';

const base = { MONGODB_URI: 'mongodb://localhost:27017/accounts', AUTH_SECRET: 's'.repeat(32) };

describe('validateEnv', () => {
  it('starts with the two required keys only', () => {
    expect(validateEnv(base)).toMatchObject({ PORT: 3002, PUBLIC_URL: 'http://localhost:5173', TRUST_PROXY_HOPS: 0 });
  });

  it('reads an empty value as "not set"', () => {
    expect(validateEnv({ ...base, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: ' ', SMTP_URL: '', MAIL_FROM: '' }).GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it('keeps only the origin of PUBLIC_URL', () => {
    expect(validateEnv({ ...base, PUBLIC_URL: 'https://example.com/app/' }).PUBLIC_URL).toBe('https://example.com');
  });

  it.each([
    [{ AUTH_SECRET: 'short' }],
    [{ PUBLIC_URL: 'javascript:alert(1)' }],
    [{ GOOGLE_CLIENT_ID: 'id' }],
    [{ APPLE_CLIENT_SECRET: 'secret' }],
    [{ SMTP_URL: 'smtp://localhost:25' }],
    [{ SMTP_URL: 'http://localhost', MAIL_FROM: 'a@b.c' }],
  ])('refuses %j', (override) => {
    expect(() => validateEnv({ ...base, ...override })).toThrow();
  });
});
