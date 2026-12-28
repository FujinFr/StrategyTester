// The ready-made rules of the portfolio page. Copies of schema/examples (a test keeps the conditions equal): the Docker build of
// the front only sees frontend/. Pure data.
import type { Rule } from '../types';
import { BREAKOUT_RULE } from './comparison';

export const EXAMPLE_RULES: Rule[] = [
  {
    version: 1,
    name: 'Croisement de moyennes',
    description: 'Long quand la SMA 20 passe au-dessus de la SMA 50, short quand elle repasse dessous.',
    long: { type: 'crosses_above', left: { type: 'sma', period: 20 }, right: { type: 'sma', period: 50 } },
    short: { type: 'crosses_below', left: { type: 'sma', period: 20 }, right: { type: 'sma', period: 50 } },
  },
  {
    version: 1,
    name: 'Retour à la moyenne (RSI)',
    description: 'Achat en survente, vente en surachat.',
    long: { type: 'lt', left: { type: 'rsi', period: 14 }, right: { type: 'const', value: 30 } },
    short: { type: 'gt', left: { type: 'rsi', period: 14 }, right: { type: 'const', value: 70 } },
  },
  {
    version: 1,
    name: 'MACD dans le sens de la tendance',
    description: 'Croisement du MACD, seulement du côté de la SMA 200.',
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
    name: 'Cassure de Bollinger',
    description: 'Clôture au-dessus de la bande haute, avec un volume supérieur à 1,5 fois sa moyenne.',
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
    name: 'Stochastique en zone basse',
    description: 'Rebond du stochastique dans une tendance longue qui monte, hors forte volatilité.',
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
    name: 'Tendance forte (ADX)',
    description: "Du côté de l'EMA 50, seulement quand l'ADX dépasse 25.",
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
    name: 'Momentum sur 90 bougies',
    description: "Long si le prix a monté depuis 90 bougies, short s'il a baissé.",
    long: { type: 'gt', left: { type: 'roc', period: 90 }, right: { type: 'const', value: 0 } },
    short: { type: 'lt', left: { type: 'roc', period: 90 }, right: { type: 'const', value: 0 } },
  },
  {
    version: 1,
    name: 'Accumulation (OBV)',
    description: "Long quand l'OBV monte et dépasse sa moyenne : le volume est du côté des hausses.",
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
    name: 'Hausse dans le calme',
    description: 'Long au-dessus de la SMA 100, seulement quand la volatilité est sous sa moyenne.',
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
