import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { TOKEN_STATUSES, type TokenStatus } from '../../../interfaces/memecoin.types';

@Schema()
export class Token extends Document<any> {
  @Prop({ type: String, required: true, unique: true, description: 'Base58 address of the token mint (business key)' })
  mint: string;

  @Prop({ type: String, required: true, description: 'Display name of the token' })
  name: string;

  @Prop({ type: String, required: true, description: 'Ticker symbol of the token' })
  symbol: string;

  @Prop({ type: String, required: true, description: 'Base58 address of the wallet that created the token' })
  creator: string;

  @Prop({ type: Date, required: true, description: 'Instant the token was created on-chain' })
  createdAt: Date;

  @Prop({ type: String, enum: TOKEN_STATUSES, default: 'watched', required: true, description: 'Where the token stands in the analysis pipeline' })
  status: TokenStatus;

  @Prop({ type: String, default: null, description: 'IPFS identifier (CID) of the metadata JSON written by the creator, null when unknown' })
  metadataCid: string | null;

  @Prop({ type: Boolean, default: null, description: 'True when launched in Pump.fun\'s mayhem mode (as many tokens again are minted outside of the curve), null when unknown' })
  isMayhem: boolean | null;

  // no default: absent means "not read yet", null means "names nobody"
  @Prop({ type: String, description: 'X account named by the metadata, lower case without @; null when they name none, absent until the worker has read them' })
  xAccount?: string | null;
}

export const TokenSchema = SchemaFactory.createForClass(Token);

// Keyset pagination of GET /tokens (newest first, _id breaks the ties): one index per shape of the query.
TokenSchema.index({ createdAt: -1, _id: -1 });
TokenSchema.index({ status: 1, createdAt: -1, _id: -1 });
// The tokens of one creator, newest first: counted by GET /tokens/:mint/creator, read by the worker for the reputation.
TokenSchema.index({ creator: 1, createdAt: -1 });
// The tokens naming one X account, by creator: counted by GET /tokens/:mint/creator from the index alone.
TokenSchema.index({ xAccount: 1, creator: 1 });
