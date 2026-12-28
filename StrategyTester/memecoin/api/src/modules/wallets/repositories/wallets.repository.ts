// All persistence of the watch list. A removed wallet is kept (active: false): the detected trades and the Helius
// webhook sync refer to it. The list is keyset-paginated on (createdAt, _id) descending; `take` is the page size + 1.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { descendingAfter } from '../../../common/pagination/utils/cursor.utils';
import { isDuplicateKeyError } from '../../../utils/mongo-errors';
import { WatchedWallet } from '../entities/watched-wallet.entity';
import type { IWalletRecord } from '../interfaces/wallet-records.interface';

@Injectable()
export class WalletsRepository {
  constructor(@InjectModel(WatchedWallet.name) private readonly walletModel: Model<IWalletRecord>) {}

  /** The active wallets, newest first. */
  async listActive(after: ICursor | undefined, take: number): Promise<IWalletRecord[]> {
    const filter: QueryFilter<IWalletRecord> = { active: true };
    if (after !== undefined) {
      Object.assign(filter, descendingAfter('createdAt', after));
    }
    return this.walletModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(take).lean<IWalletRecord[]>().exec();
  }

  async findByAddress(address: string): Promise<IWalletRecord | null> {
    return this.walletModel.findOne({ address }).lean<IWalletRecord>().exec();
  }

  /** Brings back a removed wallet (same document, same createdAt). Null when there is none to bring back. */
  async reactivate(address: string): Promise<IWalletRecord | null> {
    return this.walletModel
      .findOneAndUpdate({ address, active: false }, { $set: { active: true, deactivatedAt: null } }, { returnDocument: 'after' })
      .lean<IWalletRecord>()
      .exec();
  }

  /** Inserts a new active wallet; null when the address already has a document (the unique index decides, even under concurrency). */
  async insert(address: string): Promise<IWalletRecord | null> {
    try {
      const created = await this.walletModel.create({ address });
      return created.toObject();
    } catch (error: unknown) {
      if (isDuplicateKeyError(error)) return null;
      throw error;
    }
  }

  /** True when an active wallet was deactivated by this call. */
  async deactivate(address: string): Promise<boolean> {
    const result = await this.walletModel.updateOne({ address, active: true }, { $set: { active: false, deactivatedAt: new Date() } }).exec();
    return result.modifiedCount === 1;
  }
}
