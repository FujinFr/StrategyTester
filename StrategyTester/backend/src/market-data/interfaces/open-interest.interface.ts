export interface IOpenInterest {
  coin: string;
  /** Open positions in coins, one side only. */
  coins: number;
  /** In USD, at the same moment. */
  markPrice: number;
}

/** What was kept for one hour. */
export interface IOpenInterestPoint extends Omit<IOpenInterest, 'coin'> {
  /** Start of the hour, Unix seconds. */
  time: number;
}

export interface IOpenInterestHistory {
  /** False without a database: nothing is recorded. */
  isRecording: boolean;
  /** Oldest first; an hour that was missed is absent. */
  points: IOpenInterestPoint[];
}
