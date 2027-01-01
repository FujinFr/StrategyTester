import type { IFundingRate } from '../../market-data/interfaces/funding.interface';

/** What the payments are computed from. */
export interface IFundedMarket {
  /** Flat C ABI layout. */
  candles: Float64Array;
  /** Close of the last candle, Unix seconds: a position still open is held until then. */
  end: number;
  rates: IFundingRate[];
}

/** What the funding changes to a result. */
export interface IFundingEffect {
  /** Sum of the payments, in quote currency; negative when more was received than paid. */
  paid: number;
  /** The total return once they are counted, in %. */
  totalReturnPct: number;
}

/** The effect on the strategy and on buying and holding, or why it is not known: never a silent zero. */
export type TFundingReport =
  | { strategy: IFundingEffect; buyAndHold: IFundingEffect; error: null }
  | { strategy: null; buyAndHold: null; error: string };

/** What the payments of a window are computed from, or why it is not known. */
export type TFundedMarket = { market: IFundedMarket; error: null } | { market: null; error: string };
