/** A coin that can be traded now. */
export interface ICoin {
  coin: string;
  /** Traded over the last 24 hours, in USD. */
  dayVolumeUsd: number;
  /** Paid by the longs to the shorts every hour, as a share of the position; below zero the shorts pay. Null when unknown, like the next ones. */
  hourlyFundingRate: number | null;
  /** Value of the open long positions, which is also that of the short ones. */
  openInterestUsd: number | null;
  /** Price change over the last 24 hours. */
  dayChangePct: number | null;
}
