import { describe, expect, it } from 'vitest';
import type { TradeDto } from '../types';
import { MIN_TRADES, measureLuck } from './luck';

const trades = (...returns: number[]): TradeDto[] => returns.map((returnPct, i) => (
  { side: 'LONG', entryTime: i, entryPrice: 1, exitTime: i + 1, exitPrice: 1, returnPct }
));
const repeated = (count: number, ...returns: number[]): TradeDto[] => trades(...Array<number[]>(count).fill(returns).flat());

describe('measureLuck', () => {
  it('leaves no room for luck when every trade is the same', () => {
    const luck = measureLuck(repeated(20, 1))!;
    const total = (1.01 ** 20 - 1) * 100;
    expect(luck.badReturnPct).toBeCloseTo(total);
    expect(luck.goodReturnPct).toBeCloseTo(total);
    expect(luck).toMatchObject({ losingPct: 0, badDrawdownPct: 0 });
  });

  it('finds the known odds of a fair coin', () => {
    // 100 trades of x1.1 or /1.1: the log of the return is ±0.0953 × 10, normal; 5 % sits 1.645 deviations away.
    const luck = measureLuck(repeated(50, 10, 100 / 1.1 - 100))!;
    expect(luck.losingPct).toBeGreaterThan(41); // 46 % expected: 8 % of the redraws end exactly where they began
    expect(luck.losingPct).toBeLessThan(51);
    expect(Math.log(1 + luck.medianReturnPct / 100)).toBeCloseTo(0, 0);
    expect(Math.log(1 + luck.goodReturnPct / 100) / 0.953).toBeGreaterThan(1.4);
    expect(Math.log(1 + luck.goodReturnPct / 100) / 0.953).toBeLessThan(1.9);
  });

  it('tells a gain due to one trade from a regular one', () => {
    const regular = measureLuck(repeated(10, 4, -1))!;
    const lucky = measureLuck(trades(60, ...Array<number>(19).fill(-1)))!;
    expect(regular.losingPct).toBeLessThan(5);
    expect(lucky.losingPct).toBeGreaterThan(30); // a redraw misses the only good trade about 36 % of the time
    expect(lucky.losingPct).toBeLessThan(42);
  });

  it('gives the same figures for the same trades', () => {
    expect(measureLuck(repeated(15, 5, -3))).toEqual(measureLuck(repeated(15, 5, -3)));
  });

  it('keeps a ruined account at zero, a short can lose more than everything', () => {
    const luck = measureLuck(repeated(20, -150))!;
    expect(luck).toMatchObject({ losingPct: 100, badReturnPct: -100, goodReturnPct: -100, badDrawdownPct: 100 });
  });

  it('says nothing of too few trades, or of a return the engine could not compute', () => {
    expect(measureLuck(repeated(MIN_TRADES - 1, 2))).toBeNull();
    expect(measureLuck([...repeated(MIN_TRADES, 2), ...trades(NaN)])).toBeNull();
    expect(measureLuck(repeated(2_000, 200))).toBeNull(); // 3^2000 is more than a number can hold
  });
});
