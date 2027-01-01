import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, type Schema as MongooseSchema } from 'mongoose';
import { RETURN_HORIZONS_SECS, TOKEN_STATUSES, type ReturnHorizonSecs, type TokenStatus } from '../../../interfaces/memecoin.types';

/** `_id` of the only report. */
export const CURRENT_RETURNS = 'current';

/** One verdict at one horizon, all tokens together. */
@Schema({ _id: false })
export class ReturnRow {
  @Prop({ type: String, enum: TOKEN_STATUSES, required: true, description: 'The final verdict' })
  status: TokenStatus;

  @Prop({ type: Number, enum: RETURN_HORIZONS_SECS, required: true, description: 'Seconds after the final verdict' })
  horizonSecs: ReturnHorizonSecs;

  @Prop({ type: Number, required: true, description: 'Tokens whose price was read' })
  measured: number;

  @Prop({ type: Number, required: true, description: 'Tokens that had left the curve: price not read, often winners' })
  graduated: number;

  @Prop({ type: Number, required: true, description: 'Tokens whose price was not read in time' })
  missing: number;

  @Prop({ type: Number, required: true, description: 'Measured tokens whose price was higher than at the verdict' })
  rose: number;

  @Prop({ type: Number, required: true, description: 'Measured tokens whose price had at least doubled' })
  doubled: number;

  @Prop({ type: Number, default: null, description: 'Median change of the price, before fees, in basis points; null when nothing was measured' })
  medianReturnBps: number | null;
}

const ReturnRowSchema: MongooseSchema<ReturnRow> = SchemaFactory.createForClass(ReturnRow);

/** What the price did after each verdict: one document, computed and replaced by the Rust worker. */
@Schema()
export class ReturnReport extends Document<any> {
  @Prop({ type: String, required: true, description: 'Always "current": there is one report' })
  declare _id: string;

  @Prop({ type: Date, required: true, description: 'Instant the report was computed: tells its age' })
  computedAt: Date;

  @Prop({ type: Date, required: true, description: 'The verdicts counted are later than this' })
  since: Date;

  @Prop({ type: [ReturnRowSchema], required: true, description: 'One entry per verdict and horizon reached by at least one token' })
  rows: ReturnRow[];
}

export const ReturnReportSchema: MongooseSchema<ReturnReport> = SchemaFactory.createForClass(ReturnReport);
