import { describe, expect, it } from 'vitest';
import { coin } from '../test/coin';
import { crowdedCoins, MIN_OPEN_INTEREST_USD } from './crowding';

const names = (...args: Parameters<typeof crowdedCoins>) => crowdedCoins(...args).map((c) => c.coin);

describe('crowdedCoins', () => {
  it('keeps the coins whose shorts pay, the dearest first', () => {
    const coins = [coin('A', { hourlyFundingRate: -0.00001 }), coin('B', { hourlyFundingRate: -0.0001 }), coin('UP', { hourlyFundingRate: 0.001 })];
    expect(names(coins, 'shorts')).toEqual(['B', 'A']);
  });

  it('leaves out the shorts who pay next to nothing', () => {
    expect(names([coin('NOISE', { hourlyFundingRate: -0.0000001 })], 'shorts')).toEqual([]);
  });

  it('counts the longs as crowded only above the usual rate', () => {
    const coins = [coin('USUAL'), coin('FREE', { hourlyFundingRate: 0 }), coin('UP', { hourlyFundingRate: 0.0000126 })];
    expect(names(coins, 'longs')).toEqual(['UP']);
    expect(names(coins, 'shorts')).toEqual([]);
  });

  it('gives the cost over a year and the days of trading needed to close one side', () => {
    const [found] = crowdedCoins([coin('A', { hourlyFundingRate: -0.0001, openInterestUsd: 6e6, dayVolumeUsd: 4e6, dayChangePct: 12 })], 'shorts');
    expect(found).toEqual({ coin: 'A', yearlyCostPct: expect.closeTo(87.6, 9), openInterestUsd: 6e6, daysToClose: 1.5, dayChangePct: 12 });
  });

  it('leaves out the small coins and those not measured; no trade at all is no number of days', () => {
    const paid = { hourlyFundingRate: -0.0001 };
    expect(names([
      coin('SMALL', { ...paid, openInterestUsd: MIN_OPEN_INTEREST_USD - 1 }), coin('EDGE', { ...paid, openInterestUsd: MIN_OPEN_INTEREST_USD }),
      coin('NOOI', { ...paid, openInterestUsd: null }), coin('NORATE', { hourlyFundingRate: null }),
    ], 'shorts')).toEqual(['EDGE']);
    expect(crowdedCoins([coin('DEAD', { ...paid, dayVolumeUsd: 0 })], 'shorts')[0]!.daysToClose).toBeNull();
  });
});
