import { describe, expect, it } from 'vitest';
import { isIntradaySeries, SECONDS_PER_DAY } from './time-scale';

const START = Date.UTC(2026, 0, 1) / 1000;
const every = (step: number, n = 5) => Array.from({ length: n }, (_, i) => ({ time: START + i * step }));

describe('isIntradaySeries', () => {
  it.each([['15m', 900], ['1h', 3600], ['4h', 14_400]])('%s candles → intraday', (_label, step) => {
    expect(isIntradaySeries(every(step))).toBe(true);
  });

  it('daily candles → not intraday (the boundary is strict: exactly 1 day)', () => {
    expect(isIntradaySeries(every(SECONDS_PER_DAY))).toBe(false);
    expect(isIntradaySeries(every(SECONDS_PER_DAY - 1))).toBe(true);
  });

  it('wider steps (weekly) → not intraday', () => {
    expect(isIntradaySeries(every(7 * SECONDS_PER_DAY))).toBe(false);
  });

  it('empty or single point → false (no step to measure)', () => {
    expect(isIntradaySeries([])).toBe(false);
    expect(isIntradaySeries([{ time: START }])).toBe(false);
  });

  it('a gap in the data does not hide hourly candles', () => {
    const withGap = [{ time: START }, { time: START + 3600 }, { time: START + 3 * SECONDS_PER_DAY }];
    expect(isIntradaySeries(withGap)).toBe(true);
  });

  it('a duplicated timestamp (step 0) is ignored, not read as intraday', () => {
    expect(isIntradaySeries([{ time: START }, { time: START }, { time: START + SECONDS_PER_DAY }])).toBe(false);
  });
});
