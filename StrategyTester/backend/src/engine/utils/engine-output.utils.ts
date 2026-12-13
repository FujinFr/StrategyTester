// Pure translation of the engine's flat output buffers into domain objects.
import type { IEquityPoint, IMetrics, ITrade } from '../interfaces/engine.interface';
import {
  CANDLE_STRIDE, ESide, SIDE_LONG, SIDE_SHORT, TRADE_STRIDE,
} from '../interfaces/engine.interface';

export function readMetrics(m: Float64Array): IMetrics {
  return {
    totalReturnPct: m[0]!,
    cagrPct: m[1]!,
    sharpe: m[2]!,
    maxDDPct: m[3]!,
    winRatePct: m[4]!,
    profitFactor: m[5]!,
    numTrades: Math.trunc(m[6]!),
  };
}

/** One point per candle; the time comes from the candle, the value from out_equity. */
export function readEquity(candles: Float64Array, equity: Float64Array): IEquityPoint[] {
  return Array.from(equity, (value, i) => ({ time: Math.trunc(candles[CANDLE_STRIDE * i]!), equity: value }));
}

/** Only the first `count` trades are meaningful, not max_trades. */
export function readTrades(t: Float64Array, count: number): ITrade[] {
  const trades: ITrade[] = [];
  for (let i = 0; i < count; i++) {
    const o = TRADE_STRIDE * i;
    trades.push({
      side: toSide(Math.trunc(t[o]!)),
      entryTime: Math.trunc(t[o + 1]!),
      entryPrice: t[o + 2]!,
      exitTime: Math.trunc(t[o + 3]!),
      exitPrice: t[o + 4]!,
      returnPct: t[o + 5]!,
    });
  }
  return trades;
}

function toSide(code: number): ESide {
  if (code === SIDE_LONG) return ESide.LONG;
  if (code === SIDE_SHORT) return ESide.SHORT;
  return ESide.FLAT;
}

const UTF8 = new TextDecoder();

/** UTF-8 bytes up to the first NUL (out_error; the engine never cuts inside a multibyte character). */
export function decodeCString(bytes: Uint8Array): string {
  const end = bytes.indexOf(0);
  return UTF8.decode(end === -1 ? bytes : bytes.subarray(0, end));
}
