// Fills the market database, a little about every minute:
//   1. once an hour, the open interest of every coin (Hyperliquid keeps no history of it)
//   2. the funding history of the most traded coins, page by page, until it is complete
// Does nothing without a database.
import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { MarketDatabase } from '../../database/services/market-database.service';
import type { ICoin } from '../interfaces/coin.interface';
import { FundingRepository } from '../repositories/funding.repository';
import { MarketDataRepository } from '../repositories/market-data.repository';
import { OpenInterestRepository } from '../repositories/open-interest.repository';

/** A little over the minute in which the calls are counted: at 60 s, a tick would still find those of the one before. */
const TICK_MS = 65_000;
const HOUR_MS = 3_600_000;
/** Their whole history takes about a night to read. That of the others is kept when a backtest asks for it. */
const FUNDING_COINS = 50;

@Injectable()
export class MarketRecorder implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MarketRecorder.name);
  private timer: NodeJS.Timeout | null = null;
  private isBusy = false;
  /** Start (ms) of the last hour recorded since the start. */
  private recordedHour = 0;

  constructor(
    private readonly database: MarketDatabase,
    private readonly openInterest: OpenInterestRepository,
    private readonly funding: FundingRepository,
    private readonly marketData: MarketDataRepository,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.database.isConfigured) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    void this.tick();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }

  /** Never rejects. A tick that lasts makes the next ones pass their turn. */
  async tick(): Promise<void> {
    if (this.isBusy) return;
    this.isBusy = true;
    try {
      if (!(await this.database.connect())) return;
      await this.attempt('open interest not recorded', () => this.recordOpenInterest());
      await this.attempt('funding history not filled', () => this.fillFunding());
    } finally {
      this.isBusy = false;
    }
  }

  private async recordOpenInterest(): Promise<void> {
    const hour: number = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
    if (hour === this.recordedHour) return;
    // the database is not asked first: some coins of the hour do not mean all of them, when a writing was cut
    const coins: number = await this.openInterest.record(new Date(hour));
    if (coins === 0) throw new Error('no readable figure');
    this.logger.log(`open interest of ${coins} coins recorded`);
    this.recordedHour = hour;
  }

  private async fillFunding(): Promise<void> {
    const coins: ICoin[] = await this.marketData.findCoins();
    await this.funding.fillHistory(coins.slice(0, FUNDING_COINS).map(({ coin }) => coin));
  }

  /** The two tasks are apart: the failure of one does not stop the other, and the next tick tries again. */
  private async attempt(failure: string, task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } catch (error) {
      this.logger.warn(`${failure}: ${(error as Error).message}`);
    }
  }
}
