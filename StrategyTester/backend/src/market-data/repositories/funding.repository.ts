// Where the funding rates come from: Hyperliquid `fundingHistory`, read in fixed pages (the past never changes)
// kept in memory and, when there is a database, in MongoDB.
import { Inject, Injectable, Logger } from '@nestjs/common';
import { isoDate } from '../../common/utils/iso-date';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import { IntegrationRequestError } from '../../integrations/common/errors/integration.errors';
import type { IHyperliquidFunding } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import { fundingHistory } from '../../integrations/hyperliquid/POST/info/funding-history';
import { MarketDataUnavailableError } from '../errors/market-data.errors';
import type { IFundingRate } from '../interfaces/funding.interface';
import { FundingPagesRepository } from './funding-pages.repository';

const HOUR_MS = 3_600_000;
/** An answer holds 500 payments, one an hour, and cuts the rest in silence: 20 days leave a margin. */
const PAGE_MS = 480 * HOUR_MS;
/** The first payment on Hyperliquid: asking earlier would spend calls for nothing. */
const FIRST_PAYMENT_MS = Date.UTC(2023, 4, 12);
const DAY_MS = 24 * HOUR_MS;
/** Hyperliquid allows a weight of 1,200 a minute and a page costs 45: 20 pages (over a year) leave a quarter to the candles. */
const MAX_PAGES_PER_MINUTE = 20;
/** Filling the database only uses calls that nobody needs: 15 of the 20 stay for the reports. */
const MAX_FILLING_PAGES_PER_MINUTE = 5;
const MINUTE_MS = 60_000;
/** A page is kept for good: an hour is left to Hyperliquid to publish its last payment. */
const FINAL_AFTER_MS = HOUR_MS;
/** About 40 MB; the page asked first is forgotten first. */
const MAX_REMEMBERED_PAGES = 1_000;

/** How the filling of a coin ended: `stop` when no coin can go further in this minute. */
type TFilling = 'complete' | 'failed' | 'stop';

interface IPage {
  rates: Promise<IFundingRate[]>;
  askedAt: number;
}

@Injectable()
export class FundingRepository {
  private readonly logger = new Logger(FundingRepository.name);
  /** `coin:page number` → its payments. The promise is kept, so that two reports at once ask only once. */
  private readonly pages = new Map<string, IPage>();
  /** When the last calls were made. */
  private calls: number[] = [];
  /** Coin → the last page that was over when all its pages were known to be in the database. */
  private readonly filled = new Map<string, number>();

  constructor(@Inject(ENV) private readonly env: Env, private readonly kept: FundingPagesRepository) {}

  /** The payments between two instants (Unix seconds, both included), oldest first. Any failure → MarketDataUnavailableError, in words for the user. */
  async findRates(coin: string, begin: number, end: number): Promise<IFundingRate[]> {
    if (begin * 1000 < FIRST_PAYMENT_MS - DAY_MS) {
      throw new MarketDataUnavailableError(`Hyperliquid has no funding history before ${isoDate(FIRST_PAYMENT_MS / 1000)}.`);
    }
    const pages: number[] = pagesBetween(begin * 1000, Math.min(end * 1000, Date.now()));
    await this.recall(coin, pages.filter((page) => this.remembered(coin, page, end * 1000) === null));
    const readings: Promise<IFundingRate[]>[] = [];
    for (const page of pages) {
      const reading: Promise<IFundingRate[]> | null = this.remembered(coin, page, end * 1000) ?? this.ask(coin, page);
      if (reading !== null) readings.push(reading);
    }
    // awaited even when some are missing: the next try starts from them
    const rates: IFundingRate[][] = await this.readAll(readings);
    if (readings.length < pages.length) {
      throw new MarketDataUnavailableError(tooLong(pages.length - readings.length));
    }
    return rates.flat().filter(({ time }) => time >= begin && time <= end);
  }

  /**
   * Reads what the database misses of the history of these coins, the most recent pages first, within the calls left.
   * To call again and again: it goes on where it stopped, and costs nothing once all is there.
   */
  async fillHistory(coins: string[]): Promise<void> {
    const last: number = Math.floor((Date.now() - FINAL_AFTER_MS) / PAGE_MS) - 1;
    for (const coin of coins) {
      if (this.filled.get(coin) === last) continue;
      const starts: Set<number> | null = await this.kept.findStarts(coin, PAGE_MS);
      if (starts === null) return;
      const missing: number[] = pagesBetween(FIRST_PAYMENT_MS, last * PAGE_MS).filter((page) => !starts.has(page * PAGE_MS)).reverse();
      const outcome: TFilling = await this.fillCoin(coin, missing);
      if (outcome === 'stop') return;
      if (outcome === 'complete') this.filled.set(coin, last);
    }
  }

  private async fillCoin(coin: string, missing: number[]): Promise<TFilling> {
    for (const page of missing) {
      if (!this.claimCall(MAX_FILLING_PAGES_PER_MINUTE)) return 'stop';
      try {
        const rates: IFundingRate[] = await this.fetchPage(coin, page);
        // the coin did not exist yet, nor did it in the older pages
        if (rates.length === 0) return 'complete';
        // without a place to keep it, reading more would be for nothing
        if (!(await this.keep(coin, page, rates))) return 'stop';
      } catch (error) {
        if (!(error instanceof IntegrationRequestError)) throw error;
        this.logger.warn(`funding history of ${coin} not filled: ${error.message}`);
        return 'failed'; // the other coins still get their turn
      }
    }
    return 'complete';
  }

  /** Brings the pages that the database has back into memory. */
  private async recall(coin: string, pages: number[]): Promise<void> {
    const kept: Map<number, IFundingRate[]> = await this.kept.find(coin, pages.map((page) => page * PAGE_MS), PAGE_MS);
    for (const [start, rates] of kept) {
      this.remember(pageKey(coin, start / PAGE_MS), { rates: Promise.resolve(rates), askedAt: start + PAGE_MS + FINAL_AFTER_MS });
    }
  }

  /** The page, if it was asked after everything needed from it was paid, with a minute of margin for Hyperliquid to publish it. */
  private remembered(coin: string, page: number, endMs: number): Promise<IFundingRate[]> | null {
    const known: IPage | undefined = this.pages.get(pageKey(coin, page));
    const lastHour: number = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
    const complete: boolean = known !== undefined && known.askedAt >= Math.min((page + 1) * PAGE_MS, endMs, lastHour) + MINUTE_MS;
    return complete ? known!.rates : null;
  }

  /** Null when the calls of this minute are used up. */
  private ask(coin: string, page: number): Promise<IFundingRate[]> | null {
    if (!this.claimCall(MAX_PAGES_PER_MINUTE)) return null;
    const askedAt: number = Date.now();
    const rates: Promise<IFundingRate[]> = this.fetchPage(coin, page);
    this.remember(pageKey(coin, page), { rates, askedAt });
    if (askedAt >= (page + 1) * PAGE_MS + FINAL_AFTER_MS) this.keepLater(coin, page, rates);
    return rates;
  }

  /** The report does not wait for it. A failed reading is not kept: whoever reads the page gets the error. */
  private keepLater(coin: string, page: number, reading: Promise<IFundingRate[]>): void {
    void reading.then((rates) => this.keep(coin, page, rates), () => false);
  }

  /** An empty page is not kept: an answer empty by mistake would hide the payments for good. */
  private async keep(coin: string, page: number, rates: IFundingRate[]): Promise<boolean> {
    return rates.length > 0 && this.kept.keep({ coin, start: page * PAGE_MS, lengthMs: PAGE_MS, rates });
  }

  /** Counts one more call, unless this minute already had `max` of them. */
  private claimCall(max: number): boolean {
    const now: number = Date.now();
    this.calls = this.calls.filter((at) => at > now - MINUTE_MS);
    if (this.calls.length >= max) return false;
    this.calls.push(now);
    return true;
  }

  private remember(key: string, page: IPage): void {
    this.pages.delete(key); // a Map keeps the insertion order: the page goes back to the end
    this.pages.set(key, page);
    const oldest: string | undefined = this.pages.keys().next().value;
    if (this.pages.size > MAX_REMEMBERED_PAGES && oldest !== undefined) this.pages.delete(oldest);
    page.rates.catch(() => {
      if (this.pages.get(key) === page) this.pages.delete(key);
    });
  }

  private async fetchPage(coin: string, page: number): Promise<IFundingRate[]> {
    const payments: IHyperliquidFunding[] = await fundingHistory(this.env.HYPERLIQUID_INFO_URL, {
      coin, startTime: page * PAGE_MS, endTime: (page + 1) * PAGE_MS - 1,
    });
    return payments.map(({ time, fundingRate }) => ({ time: (Math.floor(time / HOUR_MS) * HOUR_MS) / 1000, rate: Number(fundingRate) }));
  }

  private async readAll(pages: Promise<IFundingRate[]>[]): Promise<IFundingRate[][]> {
    try {
      return await Promise.all(pages);
    } catch (error) {
      if (!(error instanceof IntegrationRequestError)) throw error;
      this.logger.warn(`funding history: ${error.message}`);
      throw new MarketDataUnavailableError('Hyperliquid did not give the funding history. Run the backtest again in a minute.');
    }
  }
}

function pagesBetween(beginMs: number, endMs: number): number[] {
  const first: number = Math.floor(beginMs / PAGE_MS);
  return Array.from({ length: Math.max(0, Math.floor(endMs / PAGE_MS) - first + 1) }, (_, i) => first + i);
}

function tooLong(pagesLeft: number): string {
  const runs: number = Math.ceil(pagesLeft / MAX_PAGES_PER_MINUTE);
  const next: string = runs === 1 ? 'Run the backtest again in a minute.' : `Run the backtest ${runs} more times, a minute apart.`;
  return `The funding history of these dates is long to read. ${next}`;
}

function pageKey(coin: string, page: number): string {
  return `${coin}:${page}`;
}
