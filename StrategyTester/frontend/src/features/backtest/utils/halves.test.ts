import { describe, expect, it } from 'vitest';
import type { MarketRequest } from '../types';
import { splitInHalves } from './halves';

const DAY = 86_400;
const BEGIN = Date.UTC(2026, 0, 1) / 1000;
const market = (days: number): MarketRequest => ({
  coin: 'ETH', interval: '4h', initialCapital: 5000, feeBps: 10, slippageBps: 3, beginTime: BEGIN, endTime: BEGIN + days * DAY,
});
const bounds = (days: number) => splitInHalves(market(days)).map(({ market: { beginTime, endTime } }) => [beginTime, endTime]);

describe('splitInHalves', () => {
  it('cuts the window in the middle, and no candle belongs to both halves', () => {
    expect(bounds(10)).toEqual([[BEGIN, BEGIN + 5 * DAY - 1], [BEGIN + 5 * DAY, BEGIN + 10 * DAY]]);
  });

  it('cuts an odd number of days at a midnight, where a candle of every interval opens', () => {
    expect(bounds(7)[1]).toEqual([BEGIN + 3 * DAY, BEGIN + 7 * DAY]);
  });

  it('keeps the rest of the market', () => {
    for (const half of splitInHalves(market(10))) {
      expect(half.market).toMatchObject({ coin: 'ETH', interval: '4h', initialCapital: 5000, feeBps: 10, slippageBps: 3 });
    }
  });

  it('gives nothing when the window is too short to be cut', () => {
    expect(splitInHalves(market(1))).toEqual([]);
    expect(splitInHalves(market(2))).toHaveLength(2);
  });
});
