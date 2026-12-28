import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

/** `_id` of the only report: every position of the database. */
export const ALL_POSITIONS_REPORT = 'all';

/** Results of the paper positions (spec §12): one document, computed and replaced by the Rust worker. */
@Schema()
export class PaperPerformance extends Document<any> {
  @Prop({ type: String, required: true, description: 'Which positions the report covers: "all"' })
  declare _id: string;

  @Prop({ type: Date, required: true, description: 'Instant the results were computed: tells their age' })
  computedAt: Date;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Simulated starting capital the drawdown is computed from, in lamports (worker setting)' })
  initialCapitalLamports: Types.Decimal128;

  @Prop({ type: Number, required: true, description: 'Positions bought and not sold yet' })
  openPositions: number;

  @Prop({ type: Number, required: true, description: 'Positions bought and sold: the only ones the results are computed on' })
  closedPositions: number;

  @Prop({ type: Number, required: true, description: 'Positions whose curve graduated before a sale: no price, counted apart' })
  graduatedPositions: number;

  @Prop({ type: Number, required: true, description: 'Positions whose sale had no price for any other reason' })
  unpricedPositions: number;

  @Prop({ type: Number, required: true, description: 'Stored positions nothing can be concluded from (missing field, unknown reason, curve states out of order); expect 0' })
  unreadablePositions: number;

  @Prop({ type: Number, required: true, description: 'Positions closed with a profit' })
  wins: number;

  @Prop({ type: Number, required: true, description: 'Positions closed with a loss (closed at exactly its cost: neither)' })
  losses: number;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Sum of received − spent over the closed positions, in lamports (signed)' })
  netPnlLamports: Types.Decimal128;

  @Prop({ type: Number, description: 'Wins over all closed positions, in basis points; null without a closed position' })
  winRateBps?: number | null;

  @Prop({ type: MongooseSchema.Types.Decimal128, description: 'Average profit per closed position, in lamports (signed); null without a closed position' })
  expectancyLamports?: Types.Decimal128 | null;

  @Prop({ type: Number, description: 'Total won over total lost, in basis points (15000 = 1.5); null without a loss' })
  profitFactorBps?: number | null;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Largest fall of the realized capital from its peak, in lamports' })
  maxDrawdownLamports: Types.Decimal128;

  @Prop({ type: Number, required: true, description: 'Largest fall relative to its own peak, in basis points; above 10000 when the losses exceed the capital' })
  maxDrawdownBps: number;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Most SOL committed at the same time in closed and open positions, at cost, in lamports' })
  peakExposureLamports: Types.Decimal128;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'SOL spent on the positions whose sale has no price, in lamports: the results say nothing about it' })
  unresolvedLamports: Types.Decimal128;

  @Prop({ type: Boolean, required: true, description: 'Fewer closed positions than minClosedPositions: conclude nothing' })
  isSampleTooSmall: boolean;

  @Prop({ type: Number, required: true, description: 'Closed positions needed before the results mean anything' })
  minClosedPositions: number;
}

export const PaperPerformanceSchema = SchemaFactory.createForClass(PaperPerformance);
