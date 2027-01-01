// Pure helpers on the list of coins.
import type { IHyperliquidPerp } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import { decimal } from '../../integrations/hyperliquid/utils/decimal';
import type { ICoin } from '../interfaces/coin.interface';

/** The coins that still trade, most traded first. An unreadable volume counts as none: the coin stays listed, last. */
export function toCoins(perps: IHyperliquidPerp[]): ICoin[] {
  return perps
    .filter(({ isDelisted }) => !isDelisted)
    .map(toCoin)
    .sort((a, b) => b.dayVolumeUsd - a.dayVolumeUsd);
}

function toCoin({ name, dayNtlVlm, funding, openInterest, markPx, prevDayPx }: IHyperliquidPerp): ICoin {
  const price: number = toNumber(markPx);
  return {
    coin: name,
    dayVolumeUsd: toNumber(dayNtlVlm) || 0,
    hourlyFundingRate: finiteOrNull(toNumber(funding)),
    openInterestUsd: finiteOrNull(toNumber(openInterest) * price),
    dayChangePct: finiteOrNull((price / toNumber(prevDayPx) - 1) * 100),
  };
}

/** NaN when missing or unreadable: Number('') and Number(null) would say 0. */
export function toNumber(text: string | null | undefined): number {
  return decimal.safeParse(text).success ? Number(text) : NaN;
}

function finiteOrNull(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}
