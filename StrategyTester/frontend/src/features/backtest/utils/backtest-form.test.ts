import { describe, expect, it } from 'vitest';
import { toBacktestRequest, type BacktestFormValues } from './backtest-form';

const valid: BacktestFormValues = {
  market: { coin: 'BTC', interval: '1d', beginDate: '2024-01-01', endDate: '2024-06-01', initialCapital: '10000', feeBps: '10', slippageBps: '0' },
  fast: '10',
  slow: '30',
};

describe('toBacktestRequest', () => {
  it('valid form → market request + strategy and its two periods, fast first', () => {
    expect(toBacktestRequest(valid)).toEqual({
      ok: true,
      request: {
        coin: 'BTC', interval: '1d', strategyId: 0, params: [10, 30], initialCapital: 10000, feeBps: 10, slippageBps: 0,
        beginTime: Date.UTC(2024, 0, 1) / 1000, endTime: Date.UTC(2024, 5, 1, 23, 59, 59) / 1000,
      },
    });
  });

  it.each(['', ' ', '0', '-5', '10.5', 'abc'])('period "%s" → error, never a silent 0', (fast) => {
    const r = toBacktestRequest({ ...valid, fast });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.fast).toBeTruthy();
    expect(!r.ok && r.errors.slow).toBeUndefined();
  });

  it('market errors and strategy errors are reported together', () => {
    const r = toBacktestRequest({ ...valid, market: { ...valid.market, initialCapital: '' }, slow: 'x' });
    expect(!r.ok && r.errors.initialCapital && r.errors.slow).toBeTruthy();
  });
});
