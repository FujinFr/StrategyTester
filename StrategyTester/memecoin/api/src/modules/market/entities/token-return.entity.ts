import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import {
  RETURN_HORIZONS_SECS, RETURN_OUTCOMES, TOKEN_STATUSES, type ReturnHorizonSecs, type ReturnOutcome, type TokenStatus,
} from '../../../interfaces/memecoin.types';

const KEPT_SECONDS = 30 * 24 * 60 * 60;

/** What was found at one horizon. */
@Schema({ _id: false })
export class ReturnMeasure {
  @Prop({ type: Number, enum: RETURN_HORIZONS_SECS, required: true, description: 'Seconds after the final verdict' })
  horizonSecs: ReturnHorizonSecs;

  @Prop({ type: String, enum: RETURN_OUTCOMES, required: true, description: 'Whether a price was read' })
  outcome: ReturnOutcome;

  @Prop({ type: Number, default: null, description: 'Change of the price since the verdict, before fees, in basis points (10000 = doubled); null unless measured' })
  returnBps: number | null;

  @Prop({ type: Date, required: true, description: 'Instant of the reading, or of the conclusion that there is none' })
  at: Date;
}

const ReturnMeasureSchema: MongooseSchema<ReturnMeasure> = SchemaFactory.createForClass(ReturnMeasure);

/** Price of a token after its final verdict. Written by the Rust worker only, erased after 30 days. */
@Schema()
export class TokenReturn extends Document<any> {
  @Prop({ type: String, required: true, unique: true, description: 'Base58 address of the token mint (business key)' })
  mint: string;

  @Prop({ type: String, required: true, description: 'Base58 address of its bonding curve, read again at each horizon' })
  curve: string;

  @Prop({ type: String, enum: TOKEN_STATUSES, required: true, description: 'The final verdict' })
  status: TokenStatus;

  @Prop({ type: Date, required: true, description: 'Instant of the final verdict' })
  startedAt: Date;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Virtual SOL reserves at the verdict, in lamports: with the tokens, the starting price' })
  virtualSolReserves: Types.Decimal128;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Virtual token reserves at the verdict, in base units' })
  virtualTokenReserves: Types.Decimal128;

  @Prop({ type: [ReturnMeasureSchema], required: true, description: 'One entry per horizon reached, nearest first' })
  measures: ReturnMeasure[];

  @Prop({ type: Date, description: 'When the next horizon is reached; absent after the last one' })
  nextDueAt?: Date;
}

export const TokenReturnSchema: MongooseSchema<TokenReturn> = SchemaFactory.createForClass(TokenReturn);

// The report reads the last days; the same index erases what is older than a month.
TokenReturnSchema.index({ startedAt: 1 }, { expireAfterSeconds: KEPT_SECONDS });

// The worker asks every 30 s which tokens have a horizon reached: the finished ones are not in the index.
TokenReturnSchema.index({ nextDueAt: 1 }, { partialFilterExpression: { nextDueAt: { $exists: true } } });
