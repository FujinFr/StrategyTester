import type { IBacktestResult, IEngineRuleParams, IEngineRunParams } from '../../engine/interfaces/engine.interface';
import type { ICandleWindow } from '../../market-data/interfaces/candle.interface';
import type { TFundingReport } from './funding.interface';

/** One backtest request, below the controller: a window of candles + the engine settings. */
export interface IBacktestRequest extends IEngineRunParams {
  window: ICandleWindow;
}

/** Same, for a Voie B rule (contract v2). */
export interface IRuleBacktestRequest extends IEngineRuleParams {
  window: ICandleWindow;
}

/** What both have in common: the market and the account. */
export type IMarketRequest = Omit<IRuleBacktestRequest, 'ruleJson'>;

/** Buying at the start and holding, fees included. */
export type TBuyAndHold = Pick<IBacktestResult, 'metrics' | 'equity'>;

/** A result next to what buying at the start and holding would have given on the same candles, fees included. */
export interface IBacktestReport extends IBacktestResult {
  buyAndHold: TBuyAndHold;
  /** Apart from the metrics, which do not count it. */
  funding: TFundingReport;
}

/** Buy and hold, said as a rule: long as long as the price is above zero, so always. The engine computes it like any other. */
export const BUY_AND_HOLD_RULE: string = JSON.stringify({
  version: 1,
  long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value: 0 } },
});
