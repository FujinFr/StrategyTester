// Pure translation between the domain candle and the flat C ABI layout (owned by the engine).
import { CANDLE_STRIDE } from '../../engine/interfaces/engine.interface';
import type { ICandle } from '../interfaces/candle.interface';

/** [time, open, high, low, close, volume] × n — the layout run_backtest reads. */
export function toFlatCandles(candles: ICandle[]): Float64Array {
  const flat = new Float64Array(CANDLE_STRIDE * candles.length);
  candles.forEach((c, i) => {
    const o = CANDLE_STRIDE * i;
    flat[o] = c.time;
    flat[o + 1] = c.open;
    flat[o + 2] = c.high;
    flat[o + 3] = c.low;
    flat[o + 4] = c.close;
    flat[o + 5] = c.volume;
  });
  return flat;
}
