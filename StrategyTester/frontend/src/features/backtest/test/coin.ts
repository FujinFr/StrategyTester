import type { CoinDto } from '../types';

/** A coin for the tests and the stories: quiet, unless told otherwise. */
export const coin = (name: string, figures: Partial<CoinDto> = {}): CoinDto => ({
  coin: name, dayVolumeUsd: 1e7, hourlyFundingRate: 0.0000125, openInterestUsd: 5e6, dayChangePct: 0, ...figures,
});
