// One document per Pump.fun token ever seen. `_id` is the ObjectId Mongoose gives every document:
// other collections reference a token through it, never through the mint.
import { Schema, type Document } from 'mongoose';
import { TOKEN_STATUSES, type TokenStatus } from '../../interfaces/memecoin.types.js';

export interface Token extends Document<any> {
  mint: string;
  name: string;
  symbol: string;
  creator: string;
  created_at: Date;
  status: TokenStatus;
}

export const TokenSchema = new Schema<Token>({
  // base58 address of the mint: the business key. Unique, but not the _id, so the address
  // format can change without touching every reference.
  mint: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  symbol: { type: String, required: true },
  // base58 address of the creator wallet
  creator: { type: String, required: true },
  created_at: { type: Date, required: true },
  // mirror of the Rust enum: change both together (TOKEN_STATUSES in interfaces/memecoin.types.ts)
  status: { type: String, enum: TOKEN_STATUSES, default: 'watched', required: true },
});
