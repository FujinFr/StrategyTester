// Does a rule earn on both halves of its period, or only on one lucky stretch of the market? Pure.
import { SECONDS_PER_DAY } from '@/common/utils/time-scale';
import type { MarketRequest, MetricsDto } from '../types';

export type HalfName = 'First half' | 'Second half';

export interface Half {
  name: HalfName;
  market: MarketRequest;
}

/** The figures of a half next to buying and holding over the same days, or why it has none. */
export type HalfResult = Half & (
  | { metrics: MetricsDto; holdingPct: number | null; error: null }
  | { metrics: null; holdingPct: null; error: string }
);

/** The same market, cut at a UTC midnight. The window includes both its bounds: the first half stops one second before the second begins. */
export function splitInHalves(market: MarketRequest): Half[] {
  const days: number = Math.floor((market.endTime - market.beginTime) / SECONDS_PER_DAY);
  if (days < 2) return [];
  const middle: number = market.beginTime + Math.floor(days / 2) * SECONDS_PER_DAY;
  return [
    { name: 'First half', market: { ...market, endTime: middle - 1 } },
    { name: 'Second half', market: { ...market, beginTime: middle } },
  ];
}
