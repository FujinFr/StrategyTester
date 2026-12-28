// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { Types } from 'mongoose';
import type { WalletTradeKind } from '../../../interfaces/memecoin.types';

export interface IWalletTradeRecord {
  _id: Types.ObjectId;
  wallet: string;
  signature: string;
  kind: WalletTradeKind;
  reason: string | null;
  mint: string | null;
  tokenAmount: Types.Decimal128 | null;
  tokenDecimals: number | null;
  paidLamports: Types.Decimal128 | null;
  paidStableUnits: Types.Decimal128 | null;
  tradedAt: Date;
  detectedAt: Date;
}
