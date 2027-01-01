// Pure helpers of the comparison of a rule on several coins.
import { EngineComputationError, InvalidUserValueError } from '../../engine/errors/engine.errors';
import { MarketDataRequestError } from '../../market-data/errors/market-data.errors';
import type { ICoinResult, IComparison } from '../interfaces/comparison.interface';

type TTestedCoin = Extract<ICoinResult, { error: null }>;

export function summarizeComparison(coins: ICoinResult[]): IComparison {
  const tested: TTestedCoin[] = coins.filter((result): result is TTestedCoin => result.error === null);
  if (tested.length === 0) return { coins, medianReturnPct: null, winningCoinsPct: null, beatingHoldingPct: null };
  return {
    coins,
    medianReturnPct: median(tested.map(({ metrics }) => metrics.totalReturnPct)),
    winningCoinsPct: sharePct(tested, ({ metrics }) => metrics.totalReturnPct > 0),
    beatingHoldingPct: sharePct(tested, ({ metrics, holdingPct }) => metrics.totalReturnPct > holdingPct),
  };
}

/** `tested` is not empty. */
function sharePct(tested: TTestedCoin[], isCounted: (result: TTestedCoin) => boolean): number {
  return (100 * tested.filter(isCounted).length) / tested.length;
}

/** `values` is not empty. */
function median(values: number[]): number {
  const sorted: number[] = [...values].sort((a, b) => a - b);
  const half: number = (sorted.length - 1) / 2;
  // the one or two values in the middle: the same one twice when their number is odd
  const [low, high] = [sorted[Math.floor(half)], sorted[Math.ceil(half)]] as [number, number];
  return (low + high) / 2;
}

/**
 * True when only this coin is concerned: unknown, listed after the start of the window, too few candles for the rule,
 * or a price that ruined the account (the engine then has no finite metric to give).
 * An invalid rule or a source that is down would fail for every coin: the whole request fails, as on /rule.
 */
export function isAboutThisCoin(error: unknown): error is MarketDataRequestError | InvalidUserValueError | EngineComputationError {
  return error instanceof MarketDataRequestError || error instanceof InvalidUserValueError || error instanceof EngineComputationError;
}
