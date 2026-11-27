/** Upper bound for any window timestamp (2100-01-01 UTC): rejects absurd values at the door. */
export const MAX_UNIX_SECONDS = 4_102_444_800;

/** One OHLCV candle. `time` in Unix SECONDS, UTC (the C ABI unit). */
export interface ICandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** An asset + a [begin, end] window, Unix seconds, bounds included. */
export interface ICandleWindow {
  /** Hyperliquid coin name as returned by `meta` (BTC, ETH, kPEPE…). */
  coin: string;
  begin: number;
  end: number;
}
