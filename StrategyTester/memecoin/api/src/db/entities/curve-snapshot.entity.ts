// Bonding-curve state of a token at one instant (time series). A plain collection and not a Mongo
// time-series collection: those do not accept a unique index, and one snapshot per token and
// instant must be guaranteed.
import { Schema, type Document, type Types } from 'mongoose';

export interface CurveSnapshot extends Document<any> {
  token: Types.ObjectId;
  ts: Date;
  virtual_sol_reserves: Types.Decimal128;
  virtual_token_reserves: Types.Decimal128;
  real_sol_reserves: Types.Decimal128;
  real_token_reserves: Types.Decimal128;
  complete: boolean;
}

export const CurveSnapshotSchema = new Schema<CurveSnapshot>({
  // _id of the token. Deleting a token does NOT cascade here (Mongo has no foreign keys):
  // whoever deletes tokens deletes their snapshots too.
  token: { type: Schema.Types.ObjectId, ref: 'Token', required: true },
  ts: { type: Date, required: true },
  // Reserves are on-chain u64 amounts (20 digits at most). Decimal128 holds 34 significant digits,
  // so every u64 is exact, where a double (53 bits) would round: never a float for an amount.
  // The curve maths run on u128 products in Rust and are never stored.
  virtual_sol_reserves: { type: Schema.Types.Decimal128, required: true },
  virtual_token_reserves: { type: Schema.Types.Decimal128, required: true },
  real_sol_reserves: { type: Schema.Types.Decimal128, required: true },
  real_token_reserves: { type: Schema.Types.Decimal128, required: true },
  // true once the curve is completed (the token has graduated)
  complete: { type: Boolean, required: true },
});

// One snapshot per token and instant; also the (token, ts) index every time-series read uses.
CurveSnapshotSchema.index({ token: 1, ts: 1 }, { unique: true });
