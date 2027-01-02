// What the recorded open positions of a perp say, next to its price. Pure.
import type { UTCTimestamp } from 'lightweight-charts';
import type { TimeSeriesPoint } from '@/common/components/charts/TimeSeriesChart/TimeSeriesChart';
import { formatPercent } from '@/common/utils/format';
import { SECONDS_PER_DAY } from '@/common/utils/time-scale';
import type { OpenInterestPoint } from '../types';

/** Hours are missing when the server was stopped: a day ago is the last one recorded at most this much earlier. */
const MAX_GAP_SECONDS = 3 * 3_600;
/** Below it, in %, the change is not worth a word. */
const MIN_CHANGE_PCT = 1;

export interface OpenInterestCurves {
  /** In % of the first hour. */
  positions: TimeSeriesPoint[];
  price: TimeSeriesPoint[];
}

export interface DayChange {
  positionsPct: number;
  pricePct: number;
}

/** Both curves since the first hour that can serve as a base, so that they share one scale. Empty without one. */
export function toCurves(points: readonly OpenInterestPoint[]): OpenInterestCurves {
  const start: number = points.findIndex(isBase);
  if (start === -1) return { positions: [], price: [] };
  const base: OpenInterestPoint = points[start];
  const since: readonly OpenInterestPoint[] = points.slice(start);
  return {
    positions: since.map(({ time, coins }) => ({ time: time as UTCTimestamp, value: changePct(base.coins, coins) })),
    price: since.map(({ time, markPrice }) => ({ time: time as UTCTimestamp, value: changePct(base.markPrice, markPrice) })),
  };
}

/** What changed over the 24 hours before the last one recorded; null when that day is not known. */
export function dayChange(points: readonly OpenInterestPoint[]): DayChange | null {
  const last: OpenInterestPoint | undefined = points[points.length - 1];
  if (last === undefined) return null;
  const dayBefore: number = last.time - SECONDS_PER_DAY;
  const earlier: OpenInterestPoint[] = points.filter(({ time }) => time <= dayBefore);
  const before: OpenInterestPoint | undefined = earlier[earlier.length - 1];
  if (before === undefined || dayBefore - before.time > MAX_GAP_SECONDS || !isBase(before)) return null;
  return { positionsPct: changePct(before.coins, last.coins), pricePct: changePct(before.markPrice, last.markPrice) };
}

/** What happened, in the past: the last hour recorded may be an old one. Says nothing of what comes next. */
export function describeDayChange({ positionsPct, pricePct }: DayChange): string {
  const figures = `Open positions ${signed(positionsPct)}, price ${signed(pricePct)}.`;
  if (Math.abs(positionsPct) < MIN_CHANGE_PCT) return `${figures} About as many positions were open as the day before.`;
  const price: string = Math.abs(pricePct) < MIN_CHANGE_PCT ? 'hardly moved' : pricePct > 0 ? 'rose' : 'fell';
  return positionsPct > 0
    ? `${figures} New positions were opened while the price ${price}.`
    : `${figures} Positions were closed while the price ${price}.`;
}

function isBase({ coins, markPrice }: OpenInterestPoint): boolean {
  return coins > 0 && markPrice > 0;
}

function changePct(from: number, to: number): number {
  return (to / from - 1) * 100;
}

function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${formatPercent(value, 1)}`;
}
