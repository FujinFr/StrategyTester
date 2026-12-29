import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, type Schema as MongooseSchema } from 'mongoose';
import { REPUTATION_MEASURES, type ReputationMeasure } from '../../../interfaces/memecoin.types';

/** One measure made on the latest tokens of a creator. */
@Schema({ _id: false })
export class ReputationPart {
  @Prop({ type: String, enum: REPUTATION_MEASURES, required: true, description: 'What is measured' })
  measure: ReputationMeasure;

  @Prop({ type: Number, default: null, description: 'Share in basis points (rejected, earlySales) or score out of 100 (averageScore); null under 3 tokens' })
  value: number | null;

  @Prop({ type: Number, required: true, description: 'Tokens the measure is known for' })
  sample: number;

  @Prop({ type: String, required: true, description: 'What the measure says, one English sentence' })
  text: string;
}

export const ReputationPartSchema: MongooseSchema<ReputationPart> = SchemaFactory.createForClass(ReputationPart);

/** What became of the tokens of a creator: one document per creator of 3 tokens or more, replaced by the Rust worker. */
@Schema()
export class CreatorReputation extends Document<any> {
  @Prop({ type: String, required: true, description: 'Base58 address of the creator (business key)' })
  declare _id: string;

  @Prop({ type: Date, required: true, description: 'Instant the reputation was computed: tells its age' })
  computedAt: Date;

  @Prop({ type: [ReputationPartSchema], required: true, description: 'One entry per measure' })
  parts: ReputationPart[];
}

export const CreatorReputationSchema: MongooseSchema<CreatorReputation> = SchemaFactory.createForClass(CreatorReputation);
