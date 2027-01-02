// Records the open interest of every coin, and gives it back: Hyperliquid only gives the current one.
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Model } from 'mongoose';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import { MarketDatabase } from '../../database/services/market-database.service';
import type { IHyperliquidPerp } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import { metaAndAssetCtxs } from '../../integrations/hyperliquid/POST/info/meta-and-asset-ctxs';
import { OpenInterest, OpenInterestSchema } from '../entities/open-interest.entity';
import { MarketDataUnavailableError } from '../errors/market-data.errors';
import type { IOpenInterest, IOpenInterestHistory } from '../interfaces/open-interest.interface';
import { toOpenInterests } from '../utils/open-interest.utils';

/** How far back the history goes: 2,160 hours. */
const HISTORY_MS = 90 * 86_400_000;

@Injectable()
export class OpenInterestRepository {
  private readonly logger = new Logger(OpenInterestRepository.name);
  private readonly records: Model<OpenInterest>;

  constructor(@Inject(ENV) private readonly env: Env, private readonly database: MarketDatabase) {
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

  /** The last 90 days of a coin. Rejects while the database is down: an empty history would say that nothing was recorded. */
  async findHistory(coin: string): Promise<IOpenInterestHistory> {
    if (!this.database.isConfigured) return { isRecording: false, points: [] };
    if (!this.database.isReady) throw new MarketDataUnavailableError('the recorded positions cannot be read right now');
    try {
      const kept = await this.records.find({ coin, hour: { $gte: new Date(Date.now() - HISTORY_MS) } }).sort({ hour: 1 }).lean();
      return { isRecording: true, points: kept.map(({ hour, coins, markPrice }) => ({ time: hour.getTime() / 1000, coins, markPrice })) };
    } catch (error) {
      this.logger.warn(`open interest not read: ${(error as Error).message}`);
      throw new MarketDataUnavailableError('the recorded positions cannot be read right now');
    }
  }
}
