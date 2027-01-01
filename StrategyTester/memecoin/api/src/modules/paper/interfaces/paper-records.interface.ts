// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { Types } from 'mongoose';
import type { ExitReason, PaperStrategy, PositionStatus, TradeSide, UnevaluableReason } from '../../../interfaces/memecoin.types';

export interface IPositionRecord {
  _id: Types.ObjectId;
  mint: string;
  /** Absent on a position older than the filtered strategy. */
  strategy?: PaperStrategy;
  status: PositionStatus;
  openedAt: Date;
  closedAt?: Date;
  entrySolLamports: Types.Decimal128;
  tokensQty: Types.Decimal128;
  exitSolLamports?: Types.Decimal128;
  exitReason?: ExitReason;
  unevaluableReason?: UnevaluableReason;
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

/** The report the worker writes; a ratio that does not exist is stored as null. */
export interface IPerformanceRecord {
  _id: string;
  computedAt: Date;
  initialCapitalLamports: Types.Decimal128;
  openPositions: number;
  closedPositions: number;
  graduatedPositions: number;
  unpricedPositions: number;
  unreadablePositions: number;
  wins: number;
  losses: number;
  netPnlLamports: Types.Decimal128;
  winRateBps?: number | null;
  expectancyLamports?: Types.Decimal128 | null;
  profitFactorBps?: number | null;
  maxDrawdownLamports: Types.Decimal128;
  maxDrawdownBps: number;
  peakExposureLamports: Types.Decimal128;
  unresolvedLamports: Types.Decimal128;
  isSampleTooSmall: boolean;
  minClosedPositions: number;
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
