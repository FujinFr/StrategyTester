import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Rule } from '../types';
import { BREAKOUT_RULE, defaultComparisonFields, mostTraded, toCoinList } from './comparison';

afterEach(() => vi.useRealTimers());

it('the breakout rule is the example of the schema', () => {
  const examples = import.meta.glob<Rule>('../../../../../schema/examples/06-*.json', { eager: true, import: 'default' });
  expect(Object.values(examples).map(({ long, short }) => ({ long, short }))).toEqual([{ long: BREAKOUT_RULE.long, short: undefined }]);
});

describe('toCoinList', () => {
  it('trims, drops blanks and repeats, keeps the case and stops at 10', () => {
    expect(toCoinList([' BTC ', 'BTC', '', 'kPEPE'])).toEqual(['BTC', 'kPEPE']);
    expect(toCoinList(Array.from({ length: 12 }, (_, k) => `C${k}`))).toHaveLength(10);
  });
});

it('mostTraded takes the first 10 of the ranking', () => {
  const ranked = Array.from({ length: 12 }, (_, k) => ({ coin: `C${k}`, dayVolumeUsd: 100 - k }));
  expect(mostTraded(ranked)).toEqual(ranked.slice(0, 10).map(({ coin }) => coin));
});

it('compares the last 365 days by default', () => {
  vi.useFakeTimers({ now: new Date('2026-12-28T12:00:00Z') });
  expect(defaultComparisonFields()).toMatchObject({ beginDate: '2025-12-28', endDate: '2026-12-28' });
});
