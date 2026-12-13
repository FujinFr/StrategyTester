// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { Types } from 'mongoose';
import type { TokenStatus } from '../../../interfaces/memecoin.types';

export interface ITokenRecord {
  _id: Types.ObjectId;
  mint: string;
  name: string;
  symbol: string;
  creator: string;
  createdAt: Date;
  status: TokenStatus;
}

export interface ISnapshotRecord {
  _id: Types.ObjectId;
  token: Types.ObjectId;
  capturedAt: Date;
  virtualSolReserves: Types.Decimal128;
  virtualTokenReserves: Types.Decimal128;
  realSolReserves: Types.Decimal128;
  realTokenReserves: Types.Decimal128;
  isCurveComplete: boolean;
}

/** Decoded pagination cursor: the sort key of the last row of the previous page, plus its _id as tie-break (tokens; the history ignores `id`: its key is unique). */
export interface ICursor {
  at: Date;
  id: Types.ObjectId;
}

/** Optional bounds of a history request, both inclusive. */
export interface ITimeRange {
  from?: Date;
  to?: Date;
}
