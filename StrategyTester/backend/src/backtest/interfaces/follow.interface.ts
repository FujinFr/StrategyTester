import type { ESide, IEngineRuleParams, IEquityPoint, ITrade } from '../../engine/interfaces/engine.interface';
import type { ICandleWindow } from '../../market-data/interfaces/candle.interface';

/** Candles read before the day the user starts to follow: the indicators need a past. Fixed, so that the figures do not move with the time of the reading. */
export const WARMUP_CANDLES = 1_000;
/** What the account is worth at the instant a rule is followed from: a scale for the curves. */
export const FOLLOWED_CAPITAL = 10_000;

/** A rule to look at as it goes, from the instant `since` (Unix seconds). Nothing is bought or sold. */
export interface IFollowRequest extends Omit<IEngineRuleParams, 'initialCapital'> {
  market: Pick<ICandleWindow, 'coin' | 'interval'>;
  since: number;
}

/** The position the rule holds now. */
export interface IOpenPosition {
  side: ESide;
  entryTime: number;
  entryPrice: number;
  /** As if it were closed now, fees included, in %. */
  returnPct: number;
}

/** What the rule did since then. */
export interface IFollowReport {
  /** Price of the asset, a few seconds old. */
  price: number;
  /** null: out of the market. */
  position: IOpenPosition | null;
  /** In %, as if the account had joined the position held at that moment. */
  returnPct: number;
  /** Buying at that moment and holding, in %. */
  holdingPct: number;
  /** Trades closed since then, oldest first. */
  trades: ITrade[];
  /** One point per candle, from `FOLLOWED_CAPITAL` at the candle closed just before. */
  equity: IEquityPoint[];
  /** Holding, on the same candles. */
  holdingEquity: IEquityPoint[];
}
