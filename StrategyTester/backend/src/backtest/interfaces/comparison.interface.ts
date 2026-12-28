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

/** Either `metrics` or `error` is null. */
export interface ICoinResult {
  coin: string;
  metrics: IBacktestResult['metrics'] | null;
  error: string | null;
}

export interface IComparison {
  coins: ICoinResult[];
  medianReturnPct: number | null;
  winningCoinsPct: number | null;
}
