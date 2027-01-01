import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultMarketFields, toMarketFields, toMarketRequest, withInterval } from './market';
import type { MarketFieldsValue } from '../types';

const valid: MarketFieldsValue = { coin: ' ETH ', interval: '4h', beginDate: '2024-01-01', endDate: '2024-01-02', initialCapital: '10000', feeBps: '10', slippageBps: '5' };

describe('toMarketRequest', () => {
  it('trims the coin, converts numbers and UTC dates to Unix seconds', () => {
    expect(toMarketRequest(valid)).toEqual({
      ok: true,
      request: { coin: 'ETH', interval: '4h', beginTime: 1704067200, endTime: 1704239999, initialCapital: 10000, feeBps: 10, slippageBps: 5 },
    });
  });

  it('ends with the last second of the end day, so that its intraday candles are all asked for', () => {
    const r = toMarketRequest({ ...valid, interval: '1h', endDate: '2024-01-31' });
    expect(r.ok && new Date(r.request.endTime * 1000).toISOString()).toBe('2024-01-31T23:59:59.000Z');
    expect(toMarketRequest({ ...valid, endDate: valid.beginDate }).ok).toBe(false);
  });

  it.each(['coin', 'initialCapital', 'feeBps', 'slippageBps'] as const)('empty %s → error on that field, never a silent 0', (field) => {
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

  it.each(['-1', '1001', 'x'])('slippage %s refused', (slippageBps) => {
    const r = toMarketRequest({ ...valid, slippageBps });
    expect(!r.ok && r.errors.slippageBps).toBeTruthy();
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

it('toMarketFields gives back the days and figures the request came from', () => {
  const r = toMarketRequest(valid);
  expect(r.ok && toMarketFields(r.request)).toEqual({ ...valid, coin: 'ETH' });
});

describe('defaultMarketFields', () => {
  afterEach(() => void vi.useRealTimers());

  it('is a valid request over the last 365 days', () => {
    // noon on the machine: the default end is the user's own day
    vi.useFakeTimers({ now: new Date(2026, 11, 28, 12) });
    expect(defaultMarketFields()).toMatchObject({ beginDate: '2025-12-28', endDate: '2026-12-28' });
    expect(toMarketRequest(defaultMarketFields()).ok).toBe(true);
  });

  it('a shorter interval moves the start to where the history begins, and never backwards', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 28, 12) });
    expect(withInterval(defaultMarketFields(), '15m').beginDate).toBe('2026-11-08');
    expect(withInterval({ ...defaultMarketFields(), beginDate: '2026-12-01' }, '15m').beginDate).toBe('2026-12-01');
  });
});
