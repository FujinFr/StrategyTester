// The trades of the watched wallets. Read-only: the Rust worker is the only writer.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { descendingAfter } from '../../../common/pagination/utils/cursor.utils';
import { WalletTrade } from '../entities/wallet-trade.entity';
import type { IWalletTradeRecord } from '../interfaces/wallet-trade-records.interface';

@Injectable()
export class WalletTradesRepository {
  constructor(@InjectModel(WalletTrade.name) private readonly tradeModel: Model<IWalletTradeRecord>) {}

  /** Newest first. */
  async list(after: ICursor | undefined, take: number): Promise<IWalletTradeRecord[]> {
    return this.tradeModel
      .find(after === undefined ? {} : descendingAfter('tradedAt', after))
      .sort({ tradedAt: -1, _id: -1 })
      .limit(take)
      .lean<IWalletTradeRecord[]>()
      .exec();
  }
}
