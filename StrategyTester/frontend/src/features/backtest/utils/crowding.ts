// Which side of a perp is crowded, from the live funding and open interest. Pure.
import type { CoinDto } from '../types';

export type CrowdedSide = 'shorts' | 'longs';

/** What the longs pay when nothing happens (Hyperliquid: 0.01% every 8 hours). Above it, they pay to stay. */
const USUAL_HOURLY_RATE = 0.0000125;
/** Below it, one trader can move the funding alone: the coin says nothing. In USD. */
export const MIN_OPEN_INTEREST_USD = 1_000_000;
/** Below it, the side pays too little to want to leave. In % of the position. */
const MIN_YEARLY_COST_PCT = 5;
const HOURS_PER_YEAR = 24 * 365;

export interface CrowdedCoin {
  coin: string;
  /** What the crowded side pays over a year at the current rate, the usual one included, in % of its position. */
  yearlyCostPct: number;
  openInterestUsd: number;
  /** Days of trading, at the volume of the last 24 hours, needed to close every position of one side; null without any trade. */
  daysToClose: number | null;
  dayChangePct: number | null;
}

/** The coins where this side pays to keep its positions, the one that pays most first. */
export function crowdedCoins(coins: readonly CoinDto[], side: CrowdedSide): CrowdedCoin[] {
  return coins
    .flatMap((coin) => toCrowded(coin, side) ?? [])
    .sort((a, b) => b.yearlyCostPct - a.yearlyCostPct);
}

function toCrowded({ coin, hourlyFundingRate, openInterestUsd, dayVolumeUsd, dayChangePct }: CoinDto, side: CrowdedSide): CrowdedCoin | null {
  if (hourlyFundingRate === null || openInterestUsd === null || openInterestUsd < MIN_OPEN_INTEREST_USD) return null;
  const yearlyCostPct: number = Math.abs(hourlyFundingRate) * HOURS_PER_YEAR * 100;
  const pays: boolean = side === 'shorts' ? hourlyFundingRate < 0 : hourlyFundingRate > USUAL_HOURLY_RATE;
  if (!pays || yearlyCostPct < MIN_YEARLY_COST_PCT) return null;
  return {
    coin,
    yearlyCostPct,
    openInterestUsd,
    daysToClose: dayVolumeUsd > 0 ? openInterestUsd / dayVolumeUsd : null,
    dayChangePct,
  };
}
