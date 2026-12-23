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
  /** Absent from the tokens stored before the field existed. */
  isMayhem?: boolean | null;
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


/** Optional bounds of a history request, both inclusive. */
export interface ITimeRange {
  from?: Date;
  to?: Date;
}
