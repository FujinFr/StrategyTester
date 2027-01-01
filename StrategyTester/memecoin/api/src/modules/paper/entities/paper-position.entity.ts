import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import {
  EXIT_REASONS, PAPER_STRATEGIES, POSITION_STATUSES, UNEVALUABLE_REASONS, type ExitReason, type PaperStrategy, type PositionStatus,
  type UnevaluableReason,
} from '../../../interfaces/memecoin.types';

@Schema()
export class PaperPosition extends Document<any> {
  @Prop({ type: String, required: true, description: 'Base58 address of the token mint the position is on' })
  mint: string;

  @Prop({ type: String, enum: PAPER_STRATEGIES, description: 'The simulated portfolio the position belongs to: baseline buys every new token, filtered the ones the filters approve. Absent on the positions older than the filtered one: baseline' })
  strategy?: PaperStrategy;

  @Prop({ type: String, enum: POSITION_STATUSES, required: true, description: 'open, closed, or unevaluable when no price could be computed (never a price of 0)' })
  status: PositionStatus;

  @Prop({ type: Date, required: true, description: 'Instant of the signal that opened the position (the entry comes after the simulated latency)' })
  signalAt: Date;

  @Prop({ type: Date, required: true, description: 'Instant the simulated entry was made' })
  openedAt: Date;

  @Prop({ type: Date, description: 'Instant the position was closed, absent while open' })
  closedAt?: Date;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'SOL paid at entry, in lamports (u64, exact)' })
  entrySolLamports: Types.Decimal128;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Tokens received at entry, in smallest token units (u64, exact)' })
  tokensQty: Types.Decimal128;

  @Prop({ type: MongooseSchema.Types.Decimal128, description: 'SOL received at exit, in lamports (u64, exact), absent until the exit is computed' })
  exitSolLamports?: Types.Decimal128;

  @Prop({ type: String, enum: EXIT_REASONS, description: 'Why the position was closed, absent while open' })
  exitReason?: ExitReason;

  @Prop({ type: String, enum: UNEVALUABLE_REASONS, description: 'Why the exit has no price, only on an unevaluable position' })
  unevaluableReason?: UnevaluableReason;

  @Prop({ type: [String], default: [], description: 'The reasons the system gave for opening the position' })
  decisionReasons: string[];
}

export const PaperPositionSchema = SchemaFactory.createForClass(PaperPosition);

// One position per signal: a restarted worker that saves the same signal again finds the position it already wrote.
PaperPositionSchema.index({ mint: 1, signalAt: 1 }, { unique: true });
// Keyset pagination of GET /positions (newest first, _id breaks the ties): one index per shape of the query.
PaperPositionSchema.index({ strategy: 1, openedAt: -1, _id: -1 });
PaperPositionSchema.index({ strategy: 1, status: 1, openedAt: -1, _id: -1 });
