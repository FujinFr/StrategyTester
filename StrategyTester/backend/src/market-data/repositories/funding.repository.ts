// Where the funding rates come from: Hyperliquid `fundingHistory`, read in fixed pages kept in memory (the past never changes).
import { Inject, Injectable, Logger } from '@nestjs/common';
import { isoDate } from '../../common/utils/iso-date';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import { IntegrationRequestError } from '../../integrations/common/errors/integration.errors';
import type { IHyperliquidFunding } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import { fundingHistory } from '../../integrations/hyperliquid/POST/info/funding-history';
import { MarketDataUnavailableError } from '../errors/market-data.errors';
import type { IFundingRate } from '../interfaces/funding.interface';

const HOUR_MS = 3_600_000;
/** An answer holds 500 payments, one an hour, and cuts the rest in silence: 20 days leave a margin. */
const PAGE_MS = 480 * HOUR_MS;
/** The first payment on Hyperliquid: asking earlier would spend calls for nothing. */
const FIRST_PAYMENT_MS = Date.UTC(2023, 4, 12);
const DAY_MS = 24 * HOUR_MS;
/** Hyperliquid allows a weight of 1,200 a minute and a page costs 45: 20 pages (over a year) leave a quarter to the candles. */
const MAX_PAGES_PER_MINUTE = 20;
const MINUTE_MS = 60_000;
/** About 40 MB; the page asked first is forgotten first. */
const MAX_REMEMBERED_PAGES = 1_000;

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

  constructor(@Inject(ENV) private readonly env: Env) {}

  /** The payments between two instants (Unix seconds, both included), oldest first. Any failure → MarketDataUnavailableError, in words for the user. */
  async findRates(coin: string, begin: number, end: number): Promise<IFundingRate[]> {
    if (begin * 1000 < FIRST_PAYMENT_MS - DAY_MS) {
      throw new MarketDataUnavailableError(`Hyperliquid has no funding history before ${isoDate(FIRST_PAYMENT_MS / 1000)}.`);
    }
    const pages: number[] = pagesBetween(begin * 1000, Math.min(end * 1000, Date.now()));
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

  /** The page, if it was asked after everything needed from it was paid, with a minute of margin for Hyperliquid to publish it. */
  private remembered(coin: string, page: number, endMs: number): Promise<IFundingRate[]> | null {
    const known: IPage | undefined = this.pages.get(pageKey(coin, page));
    const lastHour: number = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
    const complete: boolean = known !== undefined && known.askedAt >= Math.min((page + 1) * PAGE_MS, endMs, lastHour) + MINUTE_MS;
    return complete ? known!.rates : null;
  }

  /** Null when the calls of this minute are used up. */
  private ask(coin: string, page: number): Promise<IFundingRate[]> | null {
    const now: number = Date.now();
    this.calls = this.calls.filter((at) => at > now - MINUTE_MS);
    if (this.calls.length >= MAX_PAGES_PER_MINUTE) return null;
    this.calls.push(now);
    const rates: Promise<IFundingRate[]> = this.fetchPage(coin, page);
    this.remember(pageKey(coin, page), { rates, askedAt: now });
    return rates;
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
