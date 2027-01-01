export interface IOpenInterest {
  coin: string;
  /** Open positions in coins, one side only. */
  coins: number;
  /** In USD, at the same moment. */
  markPrice: number;
}
