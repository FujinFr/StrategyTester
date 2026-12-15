// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { Types } from 'mongoose';

export interface IWalletRecord {
  _id: Types.ObjectId;
  address: string;
  active: boolean;
  createdAt: Date;
  deactivatedAt: Date | null;
}
