// The pages of funding kept in MongoDB. Without a database, or when it fails, nothing is found and nothing is kept: the
// caller asks Hyperliquid, as if it had never been here.
import { Injectable, Logger } from '@nestjs/common';
import type { Model } from 'mongoose';
import { MarketDatabase } from '../../database/services/market-database.service';
import { FundingPage, FundingPageSchema } from '../entities/funding-page.entity';
import type { IFundingPage, IFundingRate } from '../interfaces/funding.interface';

@Injectable()
export class FundingPagesRepository {
  private readonly logger = new Logger(FundingPagesRepository.name);
  private readonly pages: Model<FundingPage>;

  constructor(private readonly database: MarketDatabase) {
    this.pages = database.model(FundingPage.name, FundingPageSchema, 'fundingpages');
  }

  /** Among the pages of `lengthMs` that start at `starts` (ms), those that are kept: start → payments. */
  async find(coin: string, starts: number[], lengthMs: number): Promise<Map<number, IFundingRate[]>> {
    if (!this.database.isReady || starts.length === 0) return new Map();
    try {
      const kept = await this.pages.find({ coin, $or: starts.map((start) => bounds(start, lengthMs)) }).lean();
      return new Map(kept.map(({ from, payments }) => [
        from.getTime(), payments.map(({ at, rate }) => ({ time: at.getTime() / 1000, rate })),
      ]));
    } catch (error) {
      this.logger.warn(`funding pages not read: ${(error as Error).message}`);
      return new Map();
    }
  }

  /** The starts (ms) of every page of `lengthMs` kept for a coin; null when the database cannot tell. */
  async findStarts(coin: string, lengthMs: number): Promise<Set<number> | null> {
    if (!this.database.isReady) return null;
    try {
      const kept = await this.pages.find({ coin }, { from: 1, to: 1 }).lean();
      return new Set(kept.filter(({ from, to }) => to.getTime() - from.getTime() === lengthMs).map(({ from }) => from.getTime()));
    } catch (error) {
      this.logger.warn(`funding pages not listed: ${(error as Error).message}`);
      return null;
    }
  }

  /** Keeps a page for good: only for one that is over. `false` when it could not be written. */
  async keep({ coin, start, lengthMs, rates }: IFundingPage): Promise<boolean> {
    if (!this.database.isReady) return false;
    try {
      const payments = rates.map(({ time, rate }) => ({ at: new Date(time * 1000), rate }));
      // the past does not change: whoever wrote it first is right
      await this.pages.updateOne({ coin, ...bounds(start, lengthMs) }, { $setOnInsert: { payments } }, { upsert: true });
      return true;
    } catch (error) {
      this.logger.warn(`funding page not kept: ${(error as Error).message}`);
      return false;
    }
  }
}

function bounds(start: number, lengthMs: number): { from: Date; to: Date } {
  return { from: new Date(start), to: new Date(start + lengthMs) };
}
