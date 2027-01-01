import type { IHyperliquidPerp } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import type { IOpenInterest } from '../interfaces/open-interest.interface';
import { toNumber } from './coins.utils';

/** The coins that still trade. One with an unreadable figure is left out: a gap, never a zero. */
export function toOpenInterests(perps: IHyperliquidPerp[]): IOpenInterest[] {
  return perps
    .filter(({ isDelisted }) => !isDelisted)
    .map(({ name, openInterest, markPx }) => ({ coin: name, coins: toNumber(openInterest), markPrice: toNumber(markPx) }))
    .filter(({ coins, markPrice }) => Number.isFinite(coins) && Number.isFinite(markPrice));
}
