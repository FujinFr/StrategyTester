import { describe, expect, it } from 'vitest';
import type { MetricsDto, Rule, RuleNode } from '../types';
import { EXAMPLE_RULES } from './example-rules';
import { periodVariants, summarizeRobustness, type VariantResult } from './robustness';

const sma = (period: number): RuleNode => ({ type: 'sma', period });
const cross: Rule = { version: 1, long: { type: 'crosses_above', left: sma(10), right: sma(30) } };
const metrics = (totalReturnPct: number): MetricsDto =>
  ({ totalReturnPct, cagrPct: 0, sharpe: 0, maxDDPct: 0, winRatePct: 0, profitFactor: 0, numTrades: 1 });

describe('periodVariants', () => {
  it('stretches every period together, the rule as written in the middle', () => {
    const variants = periodVariants(cross);
    expect(variants.map((v) => v.changePct)).toEqual([-30, -20, -10, 0, 10, 20, 30]);
    expect(variants[0]!.rule.long).toEqual({ type: 'crosses_above', left: sma(7), right: sma(21) });
    expect(variants[3]!.rule).toBe(cross);
    expect(variants[6]!.rule.long).toEqual({ type: 'crosses_above', left: sma(13), right: sma(39) });
  });

  it('reaches periods in lists, sources and the short side; leaves thresholds and candles alone', () => {
    const rule: Rule = {
      version: 1,
      long: { type: 'and', operands: [
        { type: 'lt', left: { type: 'rsi', period: 20 }, right: { type: 'const', value: 30 } },
        { type: 'rising', source: { type: 'sma', period: 50, source: { type: 'field', name: 'close' } }, lookback: 10 },
      ] },
      short: { type: 'gt', left: { type: 'macd', fast_period: 10, slow_period: 20, output: 'macd' }, right: { type: 'const', value: 0 } },
    };
    expect(periodVariants(rule).find((v) => v.changePct === 10)!.rule).toEqual({
      version: 1,
      long: { type: 'and', operands: [
        { type: 'lt', left: { type: 'rsi', period: 22 }, right: { type: 'const', value: 30 } },
        { type: 'rising', source: { type: 'sma', period: 55, source: { type: 'field', name: 'close' } }, lookback: 11 },
      ] },
      short: { type: 'gt', left: { type: 'macd', fast_period: 11, slow_period: 22, output: 'macd' }, right: { type: 'const', value: 0 } },
    });
  });

  it('keeps each different rule once: the backend refuses twice the same', () => {
    const short: Rule = { version: 1, long: { type: 'gt', left: sma(3), right: sma(1) } };
    // 3 → 2, 2, 3, 3, 3, 4, 4
    expect(periodVariants(short).map((v) => v.changePct)).toEqual([-30, 0, 20]);
    const none: Rule = { version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value: 5 } } };
    expect(periodVariants(none)).toEqual([{ changePct: 0, rule: none }]);
  });

  it('keeps the periods within the schema', () => {
    const rule: Rule = { version: 1, long: { type: 'gt', left: sma(2), right: sma(4900) } };
    expect(periodVariants(rule)[0]!.rule.long.left).toEqual(sma(2));
    expect(periodVariants(rule).pop()!.rule.long.right).toEqual(sma(5000));
  });

  it('has something to try on every ready-made rule', () => {
    for (const rule of EXAMPLE_RULES) expect(periodVariants(rule).length, rule.name).toBeGreaterThan(1);
  });
});

describe('summarizeRobustness', () => {
  const result = (changePct: number, returnPct: number | null): VariantResult => (returnPct === null
    ? { changePct, rule: cross, metrics: null, error: 'too short' }
    : { changePct, rule: cross, metrics: metrics(returnPct), error: null });

  it('judges the changed rules only, those tested', () => {
    expect(summarizeRobustness([result(-10, -5), result(0, 40), result(10, 3), result(20, 9), result(30, null)]))
      .toEqual({ originalPct: 40, tested: 3, winning: 2, worstPct: -5, medianPct: 3 });
  });

  it('takes the middle of an even number of returns', () => {
    expect(summarizeRobustness([result(-10, 2), result(10, 4)]).medianPct).toBe(3);
  });

  it('has no figure when nothing was tested', () => {
    expect(summarizeRobustness([result(0, null), result(10, null)]))
      .toEqual({ originalPct: null, tested: 0, winning: 0, worstPct: null, medianPct: null });
  });
});
