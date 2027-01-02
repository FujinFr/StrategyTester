import { describe, expect, it } from 'vitest';
import type { OpenInterestPoint } from '../types';
import { dayChange, describeDayChange, toCurves } from './open-interest';

const HOUR = 3_600;
const at = (hour: number, coins: number, markPrice = 100): OpenInterestPoint => ({ time: hour * HOUR, coins, markPrice });

describe('toCurves', () => {
  it('counts both from the first hour', () => {
    const { positions, price } = toCurves([at(0, 200, 0.00002), at(1, 250, 0.00001)]);
    expect(positions.map(({ value }) => value)).toEqual([0, 25]);
    expect(price.map(({ value }) => value)).toEqual([0, -50]);
  });

  it('starts at the first hour with positions, never divides by zero', () => {
    expect(toCurves([at(0, 0), at(1, 10), at(2, 5)]).positions).toEqual([{ time: HOUR, value: 0 }, { time: 2 * HOUR, value: -50 }]);
    expect(toCurves([at(0, 0)])).toEqual({ positions: [], price: [] });
  });
});

describe('dayChange', () => {
  it('compares with the hour recorded 24 hours before, or a little earlier', () => {
    expect(dayChange([at(0, 100), at(20, 1), at(24, 150, 50)])).toEqual({ positionsPct: 50, pricePct: -50 });
    expect(dayChange([at(0, 100), at(27, 150)])).toEqual({ positionsPct: 50, pricePct: 0 });
  });

  it('says nothing when that hour is missing', () => {
    expect(dayChange([])).toBeNull();
    expect(dayChange([at(0, 100), at(23, 150)])).toBeNull();
    expect(dayChange([at(0, 100), at(28, 150)])).toBeNull();
    expect(dayChange([at(0, 0), at(24, 150)])).toBeNull();
  });
});

describe('describeDayChange', () => {
  it.each([
    [12, -3, 'Open positions +12.0%, price -3.0%. New positions were opened while the price fell.'],
    [12, 0.2, 'Open positions +12.0%, price +0.2%. New positions were opened while the price hardly moved.'],
    [-8, 5, 'Open positions -8.0%, price +5.0%. Positions were closed while the price rose.'],
    [0.5, 5, 'Open positions +0.5%, price +5.0%. About as many positions were open as the day before.'],
  ])('%d%% and %d%%', (positionsPct, pricePct, text) => {
    expect(describeDayChange({ positionsPct, pricePct })).toBe(text);
  });
});
