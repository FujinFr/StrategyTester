import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { WALLET_TRADE_KINDS, type WalletTradeKind } from '../../../interfaces/memecoin.types';

/** A purchase of a watched wallet, or what looks like one. Written by the Rust worker from the `jobs` queue, never by the API. */
@Schema()
export class WalletTrade extends Document<any> {
  @Prop({ type: String, required: true, description: 'Base58 address of the watched wallet' })
  wallet: string;

  @Prop({ type: String, required: true, description: 'Signature of the transaction, base58' })
  signature: string;

  @Prop({ type: String, enum: WALLET_TRADE_KINDS, required: true, description: 'buy: one token against SOL or a stablecoin; unclassified: something else, never counted as a purchase' })
  kind: WalletTradeKind;

  @Prop({ type: String, default: null, description: 'Why it is unclassified, as an English sentence; null for a purchase' })
  reason: string | null;

  @Prop({ type: String, default: null, description: 'Base58 address of the token received; null when there were several' })
  mint: string | null;

  @Prop({ type: MongooseSchema.Types.Decimal128, default: null, description: 'Tokens bought, in smallest units (u64, exact); null when unclassified' })
  tokenAmount: Types.Decimal128 | null;

  @Prop({ type: Number, default: null, description: 'Decimals of the token; null when unclassified' })
  tokenDecimals: number | null;

  @Prop({ type: MongooseSchema.Types.Decimal128, default: null, description: 'SOL given, in lamports, network fee left out; null when paid in stablecoin or unclassified' })
  paidLamports: Types.Decimal128 | null;

  @Prop({ type: MongooseSchema.Types.Decimal128, default: null, description: 'USDC and USDT given, in millionths of a dollar; null when paid in SOL or unclassified' })
  paidStableUnits: Types.Decimal128 | null;

  @Prop({ type: Date, required: true, description: 'Instant of the transaction on the chain' })
  tradedAt: Date;

  @Prop({ type: Date, required: true, description: 'Instant the worker recorded it' })
  detectedAt: Date;
}

export const WalletTradeSchema = SchemaFactory.createForClass(WalletTrade);

// The same event processed twice writes one document; one transaction can concern several watched wallets.
WalletTradeSchema.index({ signature: 1, wallet: 1 }, { unique: true });
WalletTradeSchema.index({ tradedAt: -1, _id: -1 }); // keyset pagination of GET /wallet-trades
