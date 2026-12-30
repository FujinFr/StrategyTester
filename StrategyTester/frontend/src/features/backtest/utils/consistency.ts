// How regular a result is: by month, without its best trade, time in the market, time below a peak. Pure.
import type { BacktestResponse, EquityPoint, TradeDto } from '../types';

/** One year of the table: 12 months (January first), null where the backtest has no candle or no readable figure. */
export interface YearReturns {
  year: number;
  months: (number | null)[];
  totalPct: number | null;
}

export interface Consistency {
  winningMonths: number;
  testedMonths: number;
  /** Estimated total return if the best trade had never been taken; null without a trade. */
  withoutBestTradePct: number | null;
  /** Share of the period spent in a position. */
  timeInMarketPct: number | null;
  /** Longest stretch under an earlier high, in days; it runs to the end when the high is never reached again. */
  longestDrawdownDays: number;
}

const SECONDS_PER_DAY = 86_400;

export function summarizeConsistency({ equity, trades, metrics }: BacktestResponse, years: YearReturns[]): Consistency {
  const months: number[] = years.flatMap((y) => y.months).filter((m): m is number => m !== null);
  return {
    winningMonths: months.filter((m) => m > 0).length,
    testedMonths: months.length,
    withoutBestTradePct: withoutBestTrade(metrics.totalReturnPct, trades),
    timeInMarketPct: timeInMarket(equity, trades),
    longestDrawdownDays: longestDrawdown(equity) / SECONDS_PER_DAY,
  };
}

/**
 * Return of each UTC month, measured from the last point of the month before (from the first point for the first month),
 * so that the months compound to the total return. Years in order, those without a candle left out.
 */
export function returnsByYear(equity: EquityPoint[]): YearReturns[] {
  const years = new Map<number, YearReturns>();
  if (equity.length < 2) return []; // one point: nothing to compare it with
  let monthStart: number = equity[0]!.equity;
  let yearStart: number = monthStart;
  equity.forEach((point, i) => {
    const [year, month] = utcMonth(point.time);
    const next: EquityPoint | undefined = equity[i + 1];
    const [nextYear, nextMonth] = next ? utcMonth(next.time) : [NaN, NaN];
    if (nextYear === year && nextMonth === month) return; // only the last point of a month closes it
    const row: YearReturns = years.get(year) ?? { year, months: Array<number | null>(12).fill(null), totalPct: null };
    row.months[month] = changePct(monthStart, point.equity);
    row.totalPct = changePct(yearStart, point.equity);
    years.set(year, row);
    monthStart = point.equity;
    if (nextYear !== year) yearStart = point.equity;
  });
  return [...years.values()];
}

function utcMonth(seconds: number): [year: number, month: number] {
  const date = new Date(seconds * 1000);
  return [date.getUTCFullYear(), date.getUTCMonth()];
}

/** null when there is nothing to compare with: an account at zero or below, or a figure the engine could not compute. */
function changePct(from: number, to: number): number | null {
  const change = (to / from - 1) * 100;
  return from > 0 && Number.isFinite(change) ? change : null;
}

/**
 * The engine puts the whole capital in each trade, so trades compound: taking one out divides by its own growth.
 * An estimate: when a trade follows another on the same candle, the engine sizes it before the closing fee of the first.
 */
function withoutBestTrade(totalReturnPct: number, trades: TradeDto[]): number | null {
  if (trades.length === 0) return null;
  const best: number = trades.reduce((max, t) => Math.max(max, t.returnPct), -Infinity);
  return changePct(100 + best, 100 + totalReturnPct);
}

function timeInMarket(equity: EquityPoint[], trades: TradeDto[]): number | null {
  if (equity.length < 2) return null;
  const period: number = equity[equity.length - 1]!.time - equity[0]!.time;
  const held: number = trades.reduce((sum, t) => sum + (t.side === 'FLAT' ? 0 : t.exitTime - t.entryTime), 0);
  return period > 0 ? (held / period) * 100 : null;
}

/** In seconds, from a high to the point that reaches it again. */
function longestDrawdown(equity: EquityPoint[]): number {
  if (equity.length === 0) return 0;
  let high: EquityPoint = equity[0]!;
  let longest = 0;
  let below = false;
  for (const point of equity) {
    if (point.equity < high.equity) below = true;
    if (below) longest = Math.max(longest, point.time - high.time);
    if (point.equity >= high.equity) {
      high = point;
      below = false;
    }
  }
  return longest;
}
