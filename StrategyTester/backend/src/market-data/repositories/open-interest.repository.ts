// Records the open interest of every coin: Hyperliquid only gives the current one.
import { Inject, Injectable } from '@nestjs/common';
import type { Model } from 'mongoose';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import { MarketDatabase } from '../../database/services/market-database.service';
import type { IHyperliquidPerp } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import { metaAndAssetCtxs } from '../../integrations/hyperliquid/POST/info/meta-and-asset-ctxs';
import { OpenInterest, OpenInterestSchema } from '../entities/open-interest.entity';
import type { IOpenInterest } from '../interfaces/open-interest.interface';
import { toOpenInterests } from '../utils/open-interest.utils';

@Injectable()
export class OpenInterestRepository {
  private readonly records: Model<OpenInterest>;

  constructor(@Inject(ENV) private readonly env: Env, database: MarketDatabase) {
    this.records = database.model(OpenInterest.name, OpenInterestSchema, 'openinterests');
  }

  /** Reads the open interest of now and keeps it for `hour`; gives the number of coins. What was already kept stays: to call again after a failure. */
  async record(hour: Date): Promise<number> {
    const perps: IHyperliquidPerp[] = await metaAndAssetCtxs(this.env.HYPERLIQUID_INFO_URL);
    const measuredAt = new Date();
    const read: IOpenInterest[] = toOpenInterests(perps);
    if (read.length === 0) return 0;
    await this.records.bulkWrite(read.map(({ coin, coins, markPrice }) => ({
      updateOne: { filter: { coin, hour }, update: { $setOnInsert: { measuredAt, coins, markPrice } }, upsert: true },
    })), { ordered: false });
    return read.length;
  }
}
