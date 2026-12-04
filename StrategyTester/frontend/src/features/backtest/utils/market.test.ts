import { describe, expect, it } from 'vitest';
import { toMarketRequest } from './market';

describe('toMarketRequest', () => {
  it('trims the coin, converts numbers and UTC dates to Unix seconds', () => {
    expect(toMarketRequest({ coin: ' ETH ', beginDate: '2024-01-01', endDate: '2024-01-02', initialCapital: '10000', feeBps: '10' }))
      .toEqual({ coin: 'ETH', beginTime: 1704067200, endTime: 1704153600, initialCapital: 10000, feeBps: 10 });
  });
});
