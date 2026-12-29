// What is known of the landing run on a given day. Pure: the engine already computed everything (replay.data.ts).
export interface Trade {
  side: 'LONG' | 'SHORT';
  entry: number;
  exit: number;
}

export type Position = Trade['side'] | null;

const DAY_MS = 86_400_000;

export function dayMs(firstDayMs: number, day: number): number {
  return firstDayMs + day * DAY_MS;
}

/** The position held at the end of `day`; a reversal belongs to the new trade. */
export function positionOn(trades: readonly Trade[], day: number): Position {
  return trades.find(({ entry, exit }) => entry <= day && day < exit)?.side ?? null;
}

/** SVG path of a series drawn in a `width` × `height` box, the highest value touching the top. */
export function linePath(values: readonly number[], width: number, height: number): string {
  const low: number = Math.min(...values);
  const range: number = Math.max(...values) - low || 1;
  const step: number = width / (values.length - 1);
  return values
    .map((value, day) => `${day === 0 ? 'M' : 'L'}${(day * step).toFixed(1)} ${(height - ((value - low) / range) * height).toFixed(1)}`)
    .join('');
}
