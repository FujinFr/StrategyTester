import { describe, expect, it } from 'vitest';
import { toBacktestRequest, type BacktestFormValues } from './backtest-form';

const valid: BacktestFormValues = {
  coin: ' BTC ', strategyId: '0', params: '10, 30', initialCapital: '10000', feeBps: '10',
  beginTime: '2024-01-01', endTime: '2024-06-01',
};

describe('toBacktestRequest', () => {
  it('valid form → request, dates in UTC seconds', () => {
    const r = toBacktestRequest(valid);
    expect(r).toEqual({
      ok: true,
      request: {
        coin: 'BTC', strategyId: 0, params: [10, 30], initialCapital: 10000, feeBps: 10,
        beginTime: Date.UTC(2024, 0, 1) / 1000, endTime: Date.UTC(2024, 5, 1) / 1000,
      },
    });
  });

  it.each(['strategyId', 'initialCapital', 'feeBps', 'params', 'coin'] as const)(
    'empty %s → error on that field, never a silent 0', (field) => {
      const r = toBacktestRequest({ ...valid, [field]: '  ' });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors[field]).toBeTruthy();
    });

  it('fee 0 is allowed (explicit), capital 0 is not', () => {
    expect(toBacktestRequest({ ...valid, feeBps: '0' }).ok).toBe(true);
    const r = toBacktestRequest({ ...valid, initialCapital: '0' });
    expect(!r.ok && r.errors.initialCapital).toBeTruthy();
  });

  it('negative fee or non-integer strategy → error', () => {
    const r = toBacktestRequest({ ...valid, feeBps: '-1', strategyId: '1.5' });
    expect(!r.ok && r.errors.feeBps && r.errors.strategyId).toBeTruthy();
  });

  it('params: decimals kept, a junk token is refused instead of dropped', () => {
    const ok = toBacktestRequest({ ...valid, params: '10.5 30' });
    expect(ok.ok && ok.request.params).toEqual([10.5, 30]);
    const bad = toBacktestRequest({ ...valid, params: '10, abc' });
    expect(!bad.ok && bad.errors.params).toBeTruthy();
  });

  it('begin must be before end; invalid date refused', () => {
    const r = toBacktestRequest({ ...valid, beginTime: '2024-06-01', endTime: '2024-01-01' });
    expect(!r.ok && r.errors.endTime).toBeTruthy();
    const d = toBacktestRequest({ ...valid, beginTime: '' });
    expect(!d.ok && d.errors.beginTime).toBeTruthy();
  });

  it('Infinity capital or fee → error', () => {
    const r = toBacktestRequest({ ...valid, initialCapital: '1e999', feeBps: 'Infinity' });
    expect(!r.ok && r.errors.initialCapital && r.errors.feeBps).toBeTruthy();
  });

  it('impossible date (Feb 31) → error, not rolled over to March', () => {
    const r = toBacktestRequest({ ...valid, beginTime: '2023-02-31' });
    expect(!r.ok && r.errors.beginTime).toBeTruthy();
  });
});
