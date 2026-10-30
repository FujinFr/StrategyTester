/** One OHLCV candle. `time` in Unix SECONDS, UTC (the C ABI unit). */
export interface ICandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** A [begin, end] window, Unix seconds, bounds included. */
export interface ICandleWindow {
  begin: number;
  end: number;
}
