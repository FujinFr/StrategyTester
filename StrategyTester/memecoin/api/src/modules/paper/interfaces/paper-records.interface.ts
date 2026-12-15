// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { Types } from 'mongoose';
import type { ExitReason, PositionStatus, TradeSide } from '../../../interfaces/memecoin.types';

export interface IPositionRecord {
  _id: Types.ObjectId;
  mint: string;
  status: PositionStatus;
  openedAt: Date;
  closedAt?: Date;
  entrySolLamports: Types.Decimal128;
  tokensQty: Types.Decimal128;
  exitSolLamports?: Types.Decimal128;
  exitReason?: ExitReason;
  decisionReasons: string[];
}

export interface ITradeRecord {
  _id: Types.ObjectId;
  positionId: Types.ObjectId;
  side: TradeSide;
  at: Date;
  solLamports: Types.Decimal128;
  tokens: Types.Decimal128;
  curveSnapshotAt: Date;
  reasons: string[];
}

/** The two amounts of a closed position that the realized PnL needs. */
export interface IClosedAmounts {
  entrySolLamports: Types.Decimal128;
  exitSolLamports: Types.Decimal128;
}

/** Realized PnL and the closed positions it had to leave out (an amount missing or not a u64). */
export interface IRealizedPnl {
  total: bigint;
  skipped: number;
}

/** How many positions are in each status. */
export type IStatusCounts = Record<PositionStatus, number>;
