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

/** Candle intervals the backtester accepts (a subset of Hyperliquid's): below 15m the history is too short. */
export const CANDLE_INTERVALS = ['15m', '1h', '4h', '1d'] as const;
export type TCandleInterval = (typeof CANDLE_INTERVALS)[number];
export const DEFAULT_CANDLE_INTERVAL: TCandleInterval = '1d';

/** Length of one candle, in ms (pagination step). The engine deduces periods/year from the timestamps itself. */
export const CANDLE_INTERVAL_MS: Record<TCandleInterval, number> = {
  '15m': 15 * 60_000,
  '1h': 3_600_000,
  '4h': 4 * 3_600_000,
  '1d': 86_400_000,
};

/** An asset + a [begin, end] window, Unix seconds, bounds included, at a given candle interval. */
export interface ICandleWindow {
  /** Hyperliquid coin name as returned by `meta` (BTC, ETH, kPEPE…). */
  coin: string;
  interval: TCandleInterval;
  begin: number;
  end: number;
}
