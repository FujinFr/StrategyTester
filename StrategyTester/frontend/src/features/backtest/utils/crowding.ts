// Which side of a perp is crowded, from the live funding and open interest. Pure.
import type { CoinDto } from '../types';

export type CrowdedSide = 'shorts' | 'longs';

/** What the longs pay when nothing happens (Hyperliquid: 0.01% every 8 hours). Above it, they pay to stay. */
const USUAL_HOURLY_RATE = 0.0000125;
/** Below it, one trader can move the funding alone: the coin says nothing. In USD. */
export const MIN_OPEN_INTEREST_USD = 1_000_000;
const HOURS_PER_YEAR = 24 * 365;

export interface CrowdedCoin {
  coin: string;
  /** What the crowded side pays over a year at the current rate, in % of its position. */
  yearlyCostPct: number;
  openInterestUsd: number;
  /** Days of usual trading needed to close every position of one side; null without any trade. */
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
  const pays: boolean = side === 'shorts' ? hourlyFundingRate < 0 : hourlyFundingRate > USUAL_HOURLY_RATE;
  if (!pays) return null;
  return {
    coin,
    yearlyCostPct: Math.abs(hourlyFundingRate) * HOURS_PER_YEAR * 100,
    openInterestUsd,
    daysToClose: dayVolumeUsd > 0 ? openInterestUsd / dayVolumeUsd : null,
    dayChangePct,
  };
}
