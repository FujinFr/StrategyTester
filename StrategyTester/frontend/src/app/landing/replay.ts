// What is known of the landing run on a given day. Pure: the engine already computed everything (replay.data.ts).
import { SECONDS_PER_DAY } from '@/common/utils/time-scale';

export interface Trade {
  side: 'LONG' | 'SHORT';
  entry: number;
  exit: number;
}

export type Position = Trade['side'] | null;

const DAY_MS: number = SECONDS_PER_DAY * 1000;

export function dayMs(firstDayMs: number, day: number): number {
  return firstDayMs + day * DAY_MS;
}

/** The position held at the end of `day`; a reversal belongs to the new trade. */
export function positionOn(trades: readonly Trade[], day: number): Position {
  return trades.find(({ entry, exit }) => entry <= day && day < exit)?.side ?? null;
}

export interface Range {
  low: number;
  high: number;
}

/** SVG path of a series drawn in a `width` × `height` box: `range` from bottom to top, by default the series' own extremes. */
export function linePath(values: readonly number[], width: number, height: number, range: Range = extremes(values)): string {
  const span: number = range.high - range.low || 1;
  const step: number = width / (values.length - 1);
  return values
    .map((value, day) => `${day === 0 ? 'M' : 'L'}${(day * step).toFixed(1)} ${(height - ((value - range.low) / span) * height).toFixed(1)}`)
    .join('');
}

function extremes(values: readonly number[]): Range {
  return { low: Math.min(...values), high: Math.max(...values) };
}

/** The series brought to start at `start`, to be drawn next to another one. */
export function rebase(values: readonly number[], start: number): number[] {
  return values.map((value) => (value / values[0]!) * start);
}

export function bestDay(values: readonly number[]): number {
  return values.indexOf(Math.max(...values));
}

export function changePct(from: number, to: number): number {
  return (to / from - 1) * 100;
}
