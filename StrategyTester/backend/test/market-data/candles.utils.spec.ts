import { toCandle, toFlatCandles } from '../../src/market-data/utils/candles.utils';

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

describe('toCandle', () => {
  it('converts a Hyperliquid candle: ms → seconds, numeric strings → numbers', () => {
    expect(
      toCandle({ t: 1700000000000, T: 1700086399999, s: 'BTC', i: '1d', o: '1', h: '2', l: '0.5', c: '1.5', v: '10', n: 3 }),
    ).toEqual({ time: 1700000000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 });
  });

  it('keeps very low prices and floors unaligned ms', () => {
    const c = toCandle({ t: 1700000000999, T: 0, s: 'X', i: '1d', o: '0.00000123', h: '1e-7', l: '1e-7', c: '0.00000123', v: '5', n: 1 });
    expect(c.time).toBe(1700000000);
    expect(c.open).toBe(0.00000123);
    expect(c.high).toBe(1e-7);
  });
});
