import { expect, it } from 'vitest';
import { linePath, positionOn } from './replay';
import { CLOSES, EQUITY, METRICS, TRADES } from './replay.data';

it('knows the position of a day: none before the first trade, the new side on a reversal', () => {
  expect(positionOn(TRADES, 0)).toBeNull();
  expect(positionOn(TRADES, TRADES[0]!.entry)).toBe('LONG');
  expect(positionOn(TRADES, TRADES[0]!.exit)).toBe('SHORT');
});

it('draws the highest value at the top and the lowest at the bottom', () => {
  expect(linePath([1, 3, 2], 10, 4)).toBe('M0.0 4.0L5.0 0.0L10.0 2.0');
});

it('the figures shown belong to the curve shown', () => {
  expect(EQUITY).toHaveLength(CLOSES.length);
  expect(TRADES).toHaveLength(METRICS.trades);
  expect((EQUITY[EQUITY.length - 1]! / EQUITY[0]! - 1) * 100).toBeCloseTo(METRICS.totalReturnPct, 1);
});
