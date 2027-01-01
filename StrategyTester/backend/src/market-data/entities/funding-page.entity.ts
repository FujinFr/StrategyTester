import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, type Schema as MongooseSchema } from 'mongoose';

@Schema({ _id: false })
export class FundingPayment {
  @Prop({ type: Date, required: true, description: 'The hour it was paid' })
  at: Date;

  @Prop({ type: Number, required: true, description: 'Share of the position the longs pay to the shorts; negative: the shorts pay' })
  rate: number;
}

export const FundingPaymentSchema: MongooseSchema<FundingPayment> = SchemaFactory.createForClass(FundingPayment);

/** Every funding payment of a coin between two instants, both in the past: written once, never changed. */
@Schema({ versionKey: false })
export class FundingPage extends Document<any> {
  @Prop({ type: String, required: true, description: 'Hyperliquid name of the perp, e.g. "BTC"' })
  coin: string;

  @Prop({ type: Date, required: true, description: 'Start of the page, included' })
  from: Date;

  @Prop({ type: Date, required: true, description: 'End of the page, excluded' })
  to: Date;

  @Prop({ type: [FundingPaymentSchema], required: true, description: 'The payments, oldest first; never empty' })
  payments: FundingPayment[];
}

export const FundingPageSchema: MongooseSchema<FundingPage> = SchemaFactory.createForClass(FundingPage);
// `to` is in the key: should the length of a page change one day, the old ones are not taken for the new ones
FundingPageSchema.index({ coin: 1, from: 1, to: 1 }, { unique: true });
