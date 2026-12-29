import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, type Schema as MongooseSchema } from 'mongoose';
import { HYPE_MEASURES, type HypeMeasure } from '../../../interfaces/memecoin.types';

/** `_id` of the only report. */
export const CURRENT_HYPE = 'current';

/** What one measure brings to the hype. */
@Schema({ _id: false })
export class HypePart {
  @Prop({ type: String, enum: HYPE_MEASURES, required: true, description: 'What is measured' })
  measure: HypeMeasure;

  @Prop({ type: Number, required: true, description: 'Points earned; 0 when the measure is missing' })
  points: number;

  @Prop({ type: Number, required: true, description: 'Most points this measure can earn' })
  max: number;

  @Prop({ type: Number, default: null, description: 'Now over the average of its own history, in basis points (10000 = as usual); null when it cannot be compared' })
  ratioBps: number | null;

  @Prop({ type: String, required: true, description: 'What the measure says, one English sentence' })
  text: string;
}

export const HypePartSchema: MongooseSchema<HypePart> = SchemaFactory.createForClass(HypePart);

/** Hype of the memecoin market: one document, computed and replaced by the Rust worker. */
@Schema()
export class MarketHype extends Document<any> {
  @Prop({ type: String, required: true, description: 'Always "current": there is one report' })
  declare _id: string;

  @Prop({ type: Date, required: true, description: 'Instant the hype was computed: tells its age' })
  computedAt: Date;

  @Prop({ type: Number, default: null, description: 'Hype out of 100 (50 = a usual market); null while a history is too short or nothing is measured' })
  score: number | null;

  @Prop({ type: [HypePartSchema], required: true, description: 'One entry per measure' })
  parts: HypePart[];
}

export const MarketHypeSchema: MongooseSchema<MarketHype> = SchemaFactory.createForClass(MarketHype);
