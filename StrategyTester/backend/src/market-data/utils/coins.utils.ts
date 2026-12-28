// Pure helpers on the list of coins.
import type { IHyperliquidPerp } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import type { ICoin } from '../interfaces/coin.interface';

/** The coins that still trade, most traded first. An unreadable volume counts as none: the coin stays listed, last. */
export function toCoins(perps: IHyperliquidPerp[]): ICoin[] {
  return perps
    .filter(({ isDelisted }) => !isDelisted)
    .map(({ name, dayNtlVlm }) => ({ coin: name, dayVolumeUsd: Number(dayNtlVlm) || 0 }))
    .sort((a, b) => b.dayVolumeUsd - a.dayVolumeUsd);
}
