import { describe, expect, it } from 'vitest';
import { toMarketRequest } from './market';
import type { MarketFieldsValue } from '../types';

const valid: MarketFieldsValue = { coin: ' ETH ', interval: '4h', beginDate: '2024-01-01', endDate: '2024-01-02', initialCapital: '10000', feeBps: '10' };

describe('toMarketRequest', () => {
  it('trims the coin, converts numbers and UTC dates to Unix seconds', () => {
    expect(toMarketRequest(valid)).toEqual({
      ok: true,
      request: { coin: 'ETH', interval: '4h', beginTime: 1704067200, endTime: 1704153600, initialCapital: 10000, feeBps: 10 },
    });
  });

  it.each(['coin', 'initialCapital', 'feeBps'] as const)('empty %s → error on that field, never a silent 0', (field) => {
    const r = toMarketRequest({ ...valid, [field]: '  ' });
    expect(!r.ok && r.errors[field]).toBeTruthy();
  });

  it('fee 0 allowed; capital 0, Infinity and negative fee refused', () => {
    expect(toMarketRequest({ ...valid, feeBps: '0' }).ok).toBe(true);
    const r = toMarketRequest({ ...valid, initialCapital: '1e999', feeBps: '-1' });
    expect(!r.ok && r.errors.initialCapital && r.errors.feeBps).toBeTruthy();
    const zero = toMarketRequest({ ...valid, initialCapital: '0' });
    expect(!zero.ok && zero.errors.initialCapital).toBeTruthy();
  });

  it('dates: begin before end, impossible day (Feb 31) refused, empty refused', () => {
    const order = toMarketRequest({ ...valid, beginDate: '2024-06-01', endDate: '2024-01-01' });
    expect(!order.ok && order.errors.endDate).toBeTruthy();
    const feb = toMarketRequest({ ...valid, beginDate: '2023-02-31' });
    expect(!feb.ok && feb.errors.beginDate).toBeTruthy();
    const empty = toMarketRequest({ ...valid, endDate: '' });
    expect(!empty.ok && empty.errors.endDate).toBeTruthy();
  });
});
