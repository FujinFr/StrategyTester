import type { ICandleWindow } from '../../market-data/interfaces/candle.interface';
import type { TFundingReport } from './funding.interface';

export const MAX_DCA_EVERY_DAYS = 365;

/** Dollar-cost averaging: the same amount put in every `everyDays` days, from the first candle on. */
export interface IDcaRequest {
  window: ICandleWindow;
  /** Quote currency leaving the pocket at each purchase, costs included. */
  amount: number;
  everyDays: number;
  feeBps: number;
  slippageBps: number;
}

/** Money put in at the open of candle `index`. */
export interface IPurchase {
  index: number;
  amount: number;
}

/** What a list of purchases gives once everything is sold at the last close, costs paid. */
export interface IDcaOutcome {
  finalValue: number;
  /** Against the total put in, in %. */
  totalReturnPct: number;
  /** Yearly rate that turns every purchase, from its own date, into the final value, in %; null on a short window. */
  annualReturnPct: number | null;
  /** Furthest the position went below the money put in so far, in %; 0 when it never did. */
  worstLossPct: number;
  /** Quote currency put in per unit held, costs included; null when the costs took everything. */
  averagePrice: number | null;
}

/** `value` is at the close; the last one is net of the cost of selling. */
export interface IDcaPoint {
  time: number;
  invested: number;
  value: number;
}

/** What is computed from a list of purchases. */
export interface IDcaRun {
  outcome: IDcaOutcome;
  curve: IDcaPoint[];
}

/** The plan next to the whole sum put in on the first day. */
export interface IDcaReport {
  invested: number;
  purchases: number;
  plan: IDcaOutcome;
  lumpSum: IDcaOutcome;
  /** Of the plan, one point per candle. */
  curve: IDcaPoint[];
  /** Apart from the other figures: `strategy` is the plan, `buyAndHold` the lump sum. */
  funding: TFundingReport;
}
