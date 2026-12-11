// Bonding-curve state of a token at one instant (time series). A plain collection and not a Mongo
// time-series collection: those do not accept a unique index, and one snapshot per token and
// instant must be guaranteed.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { Token } from './token.entity';

// Reserves are on-chain u64 amounts (20 digits at most). Decimal128 holds 34 significant digits,
// so every u64 is exact, where a double (53 bits) would round: never a float for an amount.
// The curve maths run on u128 products in Rust and are never stored.
const reserve = { type: MongooseSchema.Types.Decimal128, required: true } as const;

@Schema()
export class CurveSnapshot extends Document<any> {
  // _id of the token. Deleting a token does NOT cascade here (Mongo has no foreign keys):
  // whoever deletes tokens deletes their snapshots too.
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Token.name, required: true })
  token: Types.ObjectId;

  @Prop({ type: Date, required: true })
  ts: Date;

  @Prop(reserve)
  virtual_sol_reserves: Types.Decimal128;

  @Prop(reserve)
  virtual_token_reserves: Types.Decimal128;

  @Prop(reserve)
  real_sol_reserves: Types.Decimal128;

  @Prop(reserve)
  real_token_reserves: Types.Decimal128;

  // true once the curve is completed (the token has graduated)
  @Prop({ type: Boolean, required: true })
  complete: boolean;
}

export const CurveSnapshotSchema = SchemaFactory.createForClass(CurveSnapshot);

// One snapshot per token and instant; also the (token, ts) index every time-series read uses.
CurveSnapshotSchema.index({ token: 1, ts: 1 }, { unique: true });
