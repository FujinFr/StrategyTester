import { describe, expect, it } from 'vitest';
import { describeNode, describeRule } from './describe-rule';

const sma = (period: number) => ({ type: 'sma', period });

describe('describeNode', () => {
  it.each([
    [{ type: 'const', value: 30 }, '30'],
    [{ type: 'field', name: 'close' }, 'close'],
    [sma(10), 'SMA(10)'],
    [{ type: 'sma', source: { type: 'atr', period: 14 }, period: 50 }, 'SMA(ATR(14), 50)'],
    [{ type: 'macd', fast_period: 12, slow_period: 26, signal_period: 9, output: 'signal' }, 'MACD(12, 26, 9).signal'],
    [{ type: 'avgprice' }, 'AVGPRICE'],
    [{ type: 'add', left: sma(10), right: { type: 'const', value: 1 } }, '(SMA(10) + 1)'],
    [{ type: 'gt', left: sma(10), right: sma(30) }, 'SMA(10) > SMA(30)'],
    [{ type: 'lte', left: sma(10), right: sma(30) }, 'SMA(10) ≤ SMA(30)'],
    [{ type: 'crosses_above', left: sma(10), right: sma(30) }, 'SMA(10) crosses above SMA(30)'],
    [{ type: 'between', value: { type: 'rsi', period: 14 }, low: { type: 'const', value: 30 }, high: { type: 'const', value: 70 } },
      'RSI(14) between 30 and 70'],
    [{ type: 'rising', source: sma(10), lookback: 3 }, 'SMA(10) rising over 3 bars'],
    [{ type: 'falling', source: sma(10) }, 'SMA(10) falling'],
    [{ type: 'not', operand: { type: 'gt', left: sma(10), right: sma(30) } }, 'NOT (SMA(10) > SMA(30))'],
    [{ type: 'and', operands: [{ type: 'gt', left: sma(10), right: sma(30) }, { type: 'lt', left: { type: 'rsi', period: 14 }, right: { type: 'const', value: 30 } }] },
      '(SMA(10) > SMA(30) AND RSI(14) < 30)'],
    [{ type: 'or', operands: [{ type: 'crosses_below', left: sma(10), right: sma(30) }, { type: 'const', value: -0.5 }] },
      '(SMA(10) crosses below SMA(30) OR -0.5)'],
    [{ type: 'moon_phase', period: 3 }, 'MOON_PHASE(3)'],
    [{ type: 'constructor' }, 'CONSTRUCTOR'],
  ])('%j → %s', (node, text) => {
    expect(describeNode(node)).toBe(text);
  });
});

describe('describeRule', () => {
  it('describes long, and short when present', () => {
    expect(describeRule({ version: 1, long: { type: 'gt', left: sma(10), right: sma(30) }, short: { type: 'lt', left: sma(10), right: sma(30) } }))
      .toEqual({ long: 'SMA(10) > SMA(30)', short: 'SMA(10) < SMA(30)' });
  });

  it('leaves short undefined when the rule never shorts', () => {
    expect(describeRule({ version: 1, long: { type: 'gt', left: sma(10), right: sma(30) } }).short).toBeUndefined();
  });
});
