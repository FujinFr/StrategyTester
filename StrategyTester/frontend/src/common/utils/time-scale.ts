// Chart time-axis helpers (pure, no dependency): decide from the data whether hours are worth showing.

/** One day in seconds: the daily-candle step. */
export const SECONDS_PER_DAY = 86_400;

/**
 * True when two consecutive points are less than a day apart (15m / 1h / 4h candles), so the
 * time axis must show hours. Needs the data only: the backtest response does not carry the
 * interval. Times are UTC seconds, ascending; fewer than 2 points → false.
 */
export function isIntradaySeries(points: ReadonlyArray<{ time: number }>): boolean {
  for (let i = 1; i < points.length; i++) {
    const step = points[i].time - points[i - 1].time;
    if (step > 0 && step < SECONDS_PER_DAY) return true;
  }
  return false;
}
