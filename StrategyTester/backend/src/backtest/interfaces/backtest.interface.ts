import type { IEngineRuleParams, IEngineRunParams } from '../../engine/interfaces/engine.interface';
import type { ICandleWindow } from '../../market-data/interfaces/candle.interface';

/** One backtest request, below the controller: a window of candles + the engine settings. */
export interface IBacktestRequest extends IEngineRunParams {
  window: ICandleWindow;
}

/** Same, for a Voie B rule (contract v2). */
export interface IRuleBacktestRequest extends IEngineRuleParams {
  window: ICandleWindow;
}
