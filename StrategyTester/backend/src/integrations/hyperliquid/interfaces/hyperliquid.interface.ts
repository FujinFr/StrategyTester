// Hyperliquid wire types. Times are epoch MILLISECONDS; prices and volume are decimal strings.

/** Candle intervals accepted by `candleSnapshot`. */
export type THyperliquidInterval =
  | '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '8h' | '12h' | '1d' | '3d' | '1w' | '1M';

export interface IHyperliquidCandleSnapshotRequest {
  coin: string;
  interval: THyperliquidInterval;
  startTime: number;
  endTime: number;
}

export interface IHyperliquidCandle {
  /** open time, ms */
  t: number;
  /** close time, ms */
  T: number;
  s: string;
  i: string;
  o: string;
  h: string;
  l: string;
  c: string;
  v: string;
  n: number;
}

/** One perp of `metaAndAssetCtxs`: its name and what is kept of its live figures, as decimal strings. */
export interface IHyperliquidPerp {
  name: string;
  isDelisted: boolean;
  /** Notional volume of the last 24 hours, in USD. */
  dayNtlVlm?: string | null;
  /** Hourly rate: the longs pay this share of their position to the shorts (the other way round below zero). */
  funding?: string | null;
  /** In coins, one side only: there are as many longs as shorts. */
  openInterest?: string | null;
  markPx?: string | null;
  /** Price 24 hours ago. */
  prevDayPx?: string | null;
}

/** Bounds in ms, both included. */
export interface IHyperliquidFundingRequest {
  coin: string;
  startTime: number;
  endTime: number;
}

/** One funding payment: the longs pay this share of their position to the shorts (the other way round below zero). */
export interface IHyperliquidFunding {
  /** ms, a little after the hour */
  time: number;
  fundingRate: string;
}
