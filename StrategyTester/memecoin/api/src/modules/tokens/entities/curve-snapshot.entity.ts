import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { Token } from './token.entity';

@Schema()
export class CurveSnapshot extends Document<any> {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Token.name, required: true, description: '_id of the token this snapshot belongs to' })
  token: Types.ObjectId;

  @Prop({ type: Date, required: true, description: 'Instant the bonding-curve state was read' })
  capturedAt: Date;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Virtual SOL reserves of the curve, in lamports (on-chain u64, exact)' })
  virtualSolReserves: Types.Decimal128;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Virtual token reserves of the curve, in smallest token units (on-chain u64, exact)' })
  virtualTokenReserves: Types.Decimal128;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Real SOL reserves held by the curve, in lamports (on-chain u64, exact)' })
  realSolReserves: Types.Decimal128;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Real token reserves held by the curve, in smallest token units (on-chain u64, exact)' })
  realTokenReserves: Types.Decimal128;

  @Prop({ type: Boolean, required: true, description: 'True once the curve is completed and the token has graduated' })
  isCurveComplete: boolean;

  @Prop({ type: Boolean, required: false, description: 'True when the curve did not move: its last state, written again so that it stays recent. Absent = a real change' })
  isRepeat?: boolean;

  @Prop({ type: Date, required: false, description: 'When this snapshot is erased. Absent = kept for good: the first change of each minute, and the end of the curve' })
  expiresAt?: Date;
}

export const CurveSnapshotSchema = SchemaFactory.createForClass(CurveSnapshot);

CurveSnapshotSchema.index({ token: 1, capturedAt: 1 }, { unique: true });
CurveSnapshotSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB erases them by itself, and leaves the ones without a date
