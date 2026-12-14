// PAPER_INITIAL_CAPITAL_LAMPORTS: a u64 as decimal text, validated at startup (a bad value crashes now, not later).
import { validateEnv } from '../../src/config/env';

const base = {
  MONGODB_URI: 'mongodb://localhost:27017/memecoin',
  ADMIN_API_TOKEN: 'a'.repeat(32),
  HELIUS_WEBHOOK_AUTH_SECRET: 'b'.repeat(32),
};
const capital = (value?: string): string => validateEnv({ ...base, ...(value === undefined ? {} : { PAPER_INITIAL_CAPITAL_LAMPORTS: value }) }).PAPER_INITIAL_CAPITAL_LAMPORTS;

describe('PAPER_INITIAL_CAPITAL_LAMPORTS', () => {
  it('defaults to 10 SOL', () => {
    expect(capital()).toBe('10000000000');
  });

  it.each(['0', '1', '9007199254740993', '18446744073709551615'])('accepts %s, kept as the exact text', (value) => {
    expect(capital(value)).toBe(value);
  });

  it.each(['', '-1', '1.5', '01', '1e9', ' 5', '0x10', 'abc', '18446744073709551616', '99999999999999999999'])('refuses %j', (value) => {
    expect(() => capital(value)).toThrow();
  });
});
