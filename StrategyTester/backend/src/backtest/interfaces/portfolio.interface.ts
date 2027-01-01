import type { IBacktestResult, IEquityPoint, IMetrics } from '../../engine/interfaces/engine.interface';
import type { IRuleBacktestRequest, TBuyAndHold } from './backtest.interface';

export const MIN_PORTFOLIO_RULES = 2;
export const MAX_PORTFOLIO_RULES = 10;
/** The error of a rule whose equity reached zero: a real account would have been liquidated there. */
export const WIPED_OUT = 'account wiped out: the losses exceeded the capital during the window';

/** Several rules on one coin and one window. */
export interface IPortfolioRequest extends Omit<IRuleBacktestRequest, 'ruleJson'> {
  rulesJson: string[];
}

/** A rule run by the engine, or why it could not be. */
export type TRuleRun = { result: IBacktestResult; error: null } | { result: null; error: string };

/** The figures of a rule, or why it has none. */
export type TRuleResult = { metrics: IMetrics; error: null } | { metrics: null; error: string };

/** The metrics that exist for a sum of accounts: a portfolio has no trades of its own. */
export type TPortfolioMetrics = Pick<IMetrics, 'totalReturnPct' | 'maxDDPct' | 'sharpe'>;

/** The capital split equally between the tested rules at the start, never rebalanced. */
export interface ICombinedResult {
  metrics: TPortfolioMetrics;
  equity: IEquityPoint[];
}

export interface IPortfolio {
  rules: TRuleResult[];
  /** correlations[i][j]: rule i against rule j; null when one of them was not tested or never traded. */
  correlations: (number | null)[][];
  /** Rule i with the first one, half of the capital each; null for the first one itself, and when one of the two was not tested or never traded. */
  withFirst: (TPortfolioMetrics | null)[];
  /** null when no rule could be tested. */
  combined: ICombinedResult | null;
  /** The whole capital in the coin, on the same candles; null with `combined`. */
  buyAndHold: TBuyAndHold | null;
}
