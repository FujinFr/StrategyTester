// Pure translation between the domain candle and the flat C ABI layout (owned by the engine).
import { CANDLE_STRIDE } from '../../engine/interfaces/engine.interface';
import { CANDLE_INTERVAL_MS, type ICandle, type ICandleWindow } from '../interfaces/candle.interface';
import type { IHyperliquidCandle } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';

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

/** Hyperliquid candle (ms, decimal strings) → domain candle (seconds, numbers). */
export function toCandle(c: IHyperliquidCandle): ICandle {
  return {
    time: Math.floor(c.t / 1000),
    open: Number(c.o),
    high: Number(c.h),
    low: Number(c.l),
    close: Number(c.c),
    volume: Number(c.v),
  };
}

/**
 * Why the candles do not cover the window, or null when they do. Truncated = the first candle opens
 * a full interval or more after `begin` (Hyperliquid only keeps its most recent candles); a `begin`
 * between two candle opens is not a truncation.
 */
export function windowCoverageProblem(candles: ICandle[], window: ICandleWindow): string | null {
  const what = `${window.coin} ${window.interval}`;
  if (candles.length === 0) {
    return `no closed ${what} candle between ${isoDate(window.begin)} and ${isoDate(window.end)}`;
  }
  const stepSeconds: number = CANDLE_INTERVAL_MS[window.interval] / 1000;
  if (candles[0]!.time - window.begin >= stepSeconds) {
    return `${what} history is only available from ${isoDate(candles[0]!.time)}: start the window there or pick a longer interval`;
  }
  return null;
}

/** Unix seconds → YYYY-MM-DD (UTC). */
function isoDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}
