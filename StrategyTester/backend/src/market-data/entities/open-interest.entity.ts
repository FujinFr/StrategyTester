import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, type Schema as MongooseSchema } from 'mongoose';

/** Open interest of a coin, read once an hour. Hyperliquid gives no history of it: an hour missed is missing for good. */
@Schema({ versionKey: false })
export class OpenInterest extends Document<any> {
  @Prop({ type: String, required: true, description: 'Hyperliquid name of the perp, e.g. "BTC"' })
  coin: string;

  @Prop({ type: Date, required: true, description: 'Start of the hour it stands for' })
  hour: Date;

  @Prop({ type: Date, required: true, description: 'When it was really read, somewhere in that hour' })
  measuredAt: Date;

  @Prop({ type: Number, required: true, description: 'Open positions in coins, one side only: there are as many longs as shorts' })
  coins: number;

  @Prop({ type: Number, required: true, description: 'Mark price at the same moment, in USD' })
  markPrice: number;
}

export const OpenInterestSchema: MongooseSchema<OpenInterest> = SchemaFactory.createForClass(OpenInterest);
OpenInterestSchema.index({ coin: 1, hour: 1 }, { unique: true });
