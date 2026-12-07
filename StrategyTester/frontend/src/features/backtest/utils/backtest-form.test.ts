import { describe, expect, it } from 'vitest';
import { toBacktestRequest, type BacktestFormValues } from './backtest-form';

const valid: BacktestFormValues = {
  market: { coin: 'BTC', interval: '1d', beginDate: '2024-01-01', endDate: '2024-06-01', initialCapital: '10000', feeBps: '10' },
  strategyId: '0',
  params: '10, 30',
};

describe('toBacktestRequest', () => {
  it('valid form → market request + strategy and params', () => {
    expect(toBacktestRequest(valid)).toEqual({
      ok: true,
      request: {
        coin: 'BTC', interval: '1d', strategyId: 0, params: [10, 30], initialCapital: 10000, feeBps: 10,
        beginTime: Date.UTC(2024, 0, 1) / 1000, endTime: Date.UTC(2024, 5, 1) / 1000,
      },
    });
  });

  it('empty strategy id or params → error, never a silent 0 / []', () => {
    const r = toBacktestRequest({ ...valid, strategyId: ' ', params: '' });
    expect(!r.ok && r.errors.strategyId && r.errors.params).toBeTruthy();
  });

  it('non-integer strategy → error', () => {
    const r = toBacktestRequest({ ...valid, strategyId: '1.5' });
    expect(!r.ok && r.errors.strategyId).toBeTruthy();
  });

  it('params: decimals kept, a junk token is refused instead of dropped', () => {
    const ok = toBacktestRequest({ ...valid, params: '10.5 30' });
    expect(ok.ok && ok.request.params).toEqual([10.5, 30]);
    const bad = toBacktestRequest({ ...valid, params: '10, abc' });
    expect(!bad.ok && bad.errors.params).toBeTruthy();
  });

  it('market errors and strategy errors are reported together', () => {
    const r = toBacktestRequest({ ...valid, market: { ...valid.market, initialCapital: '' }, params: 'x' });
    expect(!r.ok && r.errors.initialCapital && r.errors.params).toBeTruthy();
  });
});
