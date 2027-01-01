/** One funding payment of a perp. Hourly; every 8 hours in the first weeks of Hyperliquid (2023). */
export interface IFundingRate {
  /** The hour it was paid, Unix seconds (UTC). */
  time: number;
  /** Share of the position the longs pay to the shorts; negative: the shorts pay. */
  rate: number;
}

/** Every payment of a coin over a fixed stretch of the past. */
export interface IFundingPage {
  coin: string;
  /** ms, included */
  start: number;
  lengthMs: number;
  rates: IFundingRate[];
}
