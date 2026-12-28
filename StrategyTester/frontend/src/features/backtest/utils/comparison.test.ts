import { afterEach, expect, it, vi } from 'vitest';
import type { Rule } from '../types';
import { BREAKOUT_RULE, coinsError, defaultComparisonFields, mostTraded, toCoinList } from './comparison';

afterEach(() => vi.useRealTimers());

it('the breakout rule is the example of the schema', () => {
  const examples = import.meta.glob<Rule>('../../../../../schema/examples/06-*.json', { eager: true, import: 'default' });
  expect(Object.values(examples).map(({ long, short }) => ({ long, short }))).toEqual([{ long: BREAKOUT_RULE.long, short: undefined }]);
});

it('toCoinList trims, drops blanks and repeats, keeps the case', () => {
  expect(toCoinList([' BTC ', 'BTC', '', 'kPEPE'])).toEqual(['BTC', 'kPEPE']);
});

it('coinsError accepts 2 to 10 coins', () => {
  const list = (length: number) => Array.from({ length }, (_, k) => `C${k}`);
  expect([1, 2, 10, 11].map((count) => coinsError(list(count)) === undefined)).toEqual([false, true, true, false]);
});

it('mostTraded takes the first 10 of the ranking', () => {
  const ranked = Array.from({ length: 12 }, (_, k) => ({ coin: `C${k}`, dayVolumeUsd: 100 - k }));
  expect(mostTraded(ranked)).toEqual(ranked.slice(0, 10).map(({ coin }) => coin));
});

it('compares the last 365 days by default', () => {
  // noon on the machine: the default end is the user's own day
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 12) });
  expect(defaultComparisonFields()).toMatchObject({ beginDate: '2025-12-28', endDate: '2026-12-28' });
});
