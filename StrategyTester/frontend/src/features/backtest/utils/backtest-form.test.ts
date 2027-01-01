import { describe, expect, it } from 'vitest';
import { toBacktestRequest, toPresetRun, type BacktestFormValues } from './backtest-form';
import { PRESETS } from './preset-strategies';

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

describe('toPresetRun', () => {
  const market = { coin: 'BTC', interval: '1d', initialCapital: 10000, feeBps: 10, slippageBps: 0 };

  it('the crossover goes by id, and is reported as the rule it amounts to', () => {
    const r = toPresetRun(PRESETS[0]!, valid);
    expect(r).toMatchObject({ ok: true, run: { request: { ...market, strategyId: 0, params: [10, 30] }, tested: { name: 'Crossover of the 10 and 30 candle averages', market } } });
    expect(r.ok && r.run.tested.market).not.toHaveProperty('params');
  });

  it('a ready-made rule travels as JSON, whatever is left in the hidden periods', () => {
    const preset = PRESETS[1]!;
    const r = toPresetRun(preset, { ...valid, fast: '' });
    expect(r).toMatchObject({ ok: true, run: { request: { ...market, ruleJson: JSON.stringify(preset.rule) }, tested: { name: preset.name, rule: preset.rule, market } } });
  });

  it('a wrong market stops both', () => {
    const wrong: BacktestFormValues = { ...valid, market: { ...valid.market, coin: '' } };
    expect([toPresetRun(PRESETS[0]!, wrong).ok, toPresetRun(PRESETS[1]!, wrong).ok]).toEqual([false, false]);
  });
});
