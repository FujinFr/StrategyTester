// One document per Pump.fun token ever seen. `_id` is the ObjectId Mongoose gives every document:
// other collections reference a token through it, never through the mint.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { TOKEN_STATUSES, type TokenStatus } from '../../../interfaces/memecoin.types';

@Schema()
export class Token extends Document<any> {
  // base58 address of the mint: the business key. Unique, but not the _id, so the address
  // format can change without touching every reference.
  @Prop({ type: String, required: true, unique: true })
  mint: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true })
  symbol: string;

  // base58 address of the creator wallet
  @Prop({ type: String, required: true })
  creator: string;

  @Prop({ type: Date, required: true })
  created_at: Date;

  // mirror of the Rust enum: change both together (TOKEN_STATUSES in interfaces/memecoin.types.ts)
  @Prop({ type: String, enum: TOKEN_STATUSES, default: 'watched', required: true })
  status: TokenStatus;
}

export const TokenSchema = SchemaFactory.createForClass(Token);
