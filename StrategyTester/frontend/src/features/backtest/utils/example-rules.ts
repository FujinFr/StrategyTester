// The ready-made rules of the portfolio page. Copies of schema/examples (a test keeps the conditions equal): the Docker build of
// the front only sees frontend/. Pure data.
import type { Rule } from '../types';
import { BREAKOUT_RULE } from './comparison';

export const EXAMPLE_RULES: Rule[] = [
  {
    version: 1,
    name: 'Moving average crossover',
    description: 'Long when the SMA 20 crosses above the SMA 50, short when it crosses back below.',
    long: { type: 'crosses_above', left: { type: 'sma', period: 20 }, right: { type: 'sma', period: 50 } },
    short: { type: 'crosses_below', left: { type: 'sma', period: 20 }, right: { type: 'sma', period: 50 } },
  },
  {
    version: 1,
    name: 'Mean reversion (RSI)',
    description: 'Long when oversold, short when overbought.',
    long: { type: 'lt', left: { type: 'rsi', period: 14 }, right: { type: 'const', value: 30 } },
    short: { type: 'gt', left: { type: 'rsi', period: 14 }, right: { type: 'const', value: 70 } },
  },
  {
    version: 1,
    name: 'MACD with the trend',
    description: 'MACD crossover, only on the side of the SMA 200.',
    long: {
      type: 'and',
      operands: [
        {
          type: 'crosses_above',
          left: { type: 'macd', fast_period: 12, slow_period: 26, signal_period: 9, output: 'macd' },
          right: { type: 'macd', fast_period: 12, slow_period: 26, signal_period: 9, output: 'signal' },
        },
        { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'sma', period: 200 } },
      ],
    },
    short: {
      type: 'and',
      operands: [
        {
          type: 'crosses_below',
          left: { type: 'macd', fast_period: 12, slow_period: 26, signal_period: 9, output: 'macd' },
          right: { type: 'macd', fast_period: 12, slow_period: 26, signal_period: 9, output: 'signal' },
        },
        { type: 'lt', left: { type: 'field', name: 'close' }, right: { type: 'sma', period: 200 } },
      ],
    },
  },
  {
    version: 1,
    name: 'Bollinger breakout',
    description: 'Long when the close is above the upper band, with a volume above 1.5 times its average.',
    long: {
      type: 'and',
      operands: [
        {
          type: 'gt',
          left: { type: 'field', name: 'close' },
          right: { type: 'bbands', period: 20, stddev_up: 2, stddev_down: 2, output: 'upper' },
        },
        {
          type: 'gt',
          left: { type: 'field', name: 'volume' },
          right: {
            type: 'mul',
            left: { type: 'sma', period: 20, source: { type: 'field', name: 'volume' } },
            right: { type: 'const', value: 1.5 },
          },
        },
      ],
    },
  },
  {
    version: 1,
    name: 'Stochastic in its low zone',
    description: 'Long when the stochastic rebounds in a rising long trend, outside high volatility.',
    long: {
      type: 'and',
      operands: [
        {
          type: 'crosses_above',
          left: { type: 'stoch', fastk_period: 14, slowk_period: 3, slowd_period: 3, output: 'k' },
          right: { type: 'stoch', fastk_period: 14, slowk_period: 3, slowd_period: 3, output: 'd' },
        },
        {
          type: 'between',
          value: { type: 'stoch', fastk_period: 14, slowk_period: 3, slowd_period: 3, output: 'k' },
          low: { type: 'const', value: 0 },
          high: { type: 'const', value: 25 },
        },
        {
          type: 'not',
          operand: {
            type: 'gt',
            left: { type: 'atr', period: 14 },
            right: {
              type: 'mul',
              left: { type: 'sma', period: 50, source: { type: 'atr', period: 14 } },
              right: { type: 'const', value: 2 },
            },
          },
        },
        { type: 'rising', source: { type: 'sma', period: 200 }, lookback: 5 },
      ],
    },
  },
  BREAKOUT_RULE,
  {
    version: 1,
    name: 'Strong trend (ADX)',
    description: "On the side of the EMA 50, only when the ADX is above 25.",
    long: {
      type: 'and',
      operands: [
        { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'ema', period: 50 } },
        { type: 'gt', left: { type: 'adx', period: 14 }, right: { type: 'const', value: 25 } },
      ],
    },
    short: {
      type: 'and',
      operands: [
        { type: 'lt', left: { type: 'field', name: 'close' }, right: { type: 'ema', period: 50 } },
        { type: 'gt', left: { type: 'adx', period: 14 }, right: { type: 'const', value: 25 } },
      ],
    },
  },
  {
    version: 1,
    name: '90-candle momentum',
    description: "Long if the price rose over the last 90 candles, short if it fell.",
    long: { type: 'gt', left: { type: 'roc', period: 90 }, right: { type: 'const', value: 0 } },
    short: { type: 'lt', left: { type: 'roc', period: 90 }, right: { type: 'const', value: 0 } },
  },
  {
    version: 1,
    name: 'Accumulation (OBV)',
    description: "Long when the OBV rises and is above its average: the volume is on the buying side.",
    long: {
      type: 'and',
      operands: [
        { type: 'gt', left: { type: 'obv' }, right: { type: 'sma', period: 20, source: { type: 'obv' } } },
        { type: 'rising', source: { type: 'obv' }, lookback: 5 },
      ],
    },
  },
  {
    version: 1,
    name: 'Calm uptrend',
    description: 'Long above the SMA 100, only when the volatility is below its average.',
    long: {
      type: 'and',
      operands: [
        { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'sma', period: 100 } },
        {
          type: 'lt',
          left: { type: 'natr', period: 14 },
          right: { type: 'sma', period: 100, source: { type: 'natr', period: 14 } },
        },
      ],
    },
  },
];
