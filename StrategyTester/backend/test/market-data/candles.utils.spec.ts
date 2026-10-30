import { toFlatCandles } from '../../src/market-data/utils/candles.utils';

describe('toFlatCandles', () => {
  it('lays candles out as [time, open, high, low, close, volume] × n', () => {
    const flat = toFlatCandles([
      { time: 1, open: 2, high: 3, low: 4, close: 5, volume: 6 },
      { time: 7, open: 8, high: 9, low: 10, close: 11, volume: 12 },
    ]);
    expect(Array.from(flat)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('gives an empty buffer for no candle', () => {
    expect(toFlatCandles([])).toHaveLength(0);
  });
});
