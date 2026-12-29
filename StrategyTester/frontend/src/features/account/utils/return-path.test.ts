import { expect, it } from 'vitest';
import { returnPath, signInPath } from './return-path';

const read = (next: string) => returnPath(new URLSearchParams({ next }));

it('comes back to the page that asked for the session, query included', () => {
  const address = new URL(signInPath('/memecoin?status=watched&x=1'), 'http://app.test');
  expect(address.pathname).toBe('/sign-in');
  expect(returnPath(address.searchParams)).toBe('/memecoin?status=watched&x=1');
});

it.each(['https://evil.test', '//evil.test', '/\\evil.test', '/\t/evil.test', '/\n/evil.test', 'javascript:alert(1)', ''])('never leaves the app: %j', (next) => {
  expect(read(next)).toBe('/backtest');
});

it('opens the backtest without a return path', () => {
  expect(returnPath(new URLSearchParams())).toBe('/backtest');
});
