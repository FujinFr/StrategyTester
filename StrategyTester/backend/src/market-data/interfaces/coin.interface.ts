/** A coin that can be traded now. */
export interface ICoin {
  coin: string;
  /** Traded over the last 24 hours, in USD. */
  dayVolumeUsd: number;
}
