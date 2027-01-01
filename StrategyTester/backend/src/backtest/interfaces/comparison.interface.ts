import type { IBacktestResult } from '../../engine/interfaces/engine.interface';
import type { IRuleBacktestRequest } from './backtest.interface';

export const MIN_COMPARED_COINS = 2;
/** The coins are run one by one: this bounds the duration of a request. */
export const MAX_COMPARED_COINS = 10;

/** One rule and one window, on several coins. */
export interface IComparisonRequest extends Omit<IRuleBacktestRequest, 'window'> {
  coins: string[];
  window: Omit<IRuleBacktestRequest['window'], 'coin'>;
}

/** Past this, no other coin is started: nobody waits longer for an answer. */
export const MAX_COMPARISON_MS = 60_000;

/** The figures of a coin next to the return of buying and holding it, or why it has none. */
export type ICoinResult =
  | { coin: string; metrics: IBacktestResult['metrics']; holdingPct: number; error: null }
  | { coin: string; metrics: null; holdingPct: null; error: string };

export interface IComparison {
  coins: ICoinResult[];
  medianReturnPct: number | null;
  winningCoinsPct: number | null;
  /** Share of the coins on which the rule earned more than buying and holding. */
  beatingHoldingPct: number | null;
}
