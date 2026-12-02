// Where the candles come from: Hyperliquid `candleSnapshot`, at the window's interval (the engine
// deduces periods/year from the candle spacing). This is the ONLY file that knows the source.
import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import { IntegrationRequestError } from '../../integrations/common/errors/integration.errors';
import type { IHyperliquidCandle } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import { candleSnapshot } from '../../integrations/hyperliquid/POST/info/candle-snapshot';
import { MarketDataUnavailableError } from '../errors/market-data.errors';
import { CANDLE_INTERVAL_MS, type ICandle, type ICandleWindow } from '../interfaces/candle.interface';
import { toCandle } from '../utils/candles.utils';

/** Safety net: reaching it is an error, never a silently truncated history. */
const MAX_PAGES = 50;

@Injectable()
export class MarketDataRepository {
  constructor(@Inject(ENV) private readonly env: Env) {}

  /** Closed candles of the window at its interval, sorted by time ascending, bounds included. */
  async findCandles(window: ICandleWindow): Promise<ICandle[]> {
    try {
      const raw: IHyperliquidCandle[] = await this.fetchAllPages(window);
      return this.toWindowCandles(raw, window);
    } catch (error) {
      if (error instanceof IntegrationRequestError) throw new MarketDataUnavailableError(error.message);
      throw error;
    }
  }

  /** The page size is not documented reliably (500 or 5000): never assume it, follow the cursor. */
  private async fetchAllPages(window: ICandleWindow): Promise<IHyperliquidCandle[]> {
    // an open candle is dropped anyway: never ask for the future
    const endTime: number = Math.min(window.end * 1000, Date.now());
    // all the candles for the given window on the given token(s)
    const all: IHyperliquidCandle[] = [];
    const step: number = CANDLE_INTERVAL_MS[window.interval];
    let cursor: number = window.begin * 1000;
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) {
        throw new IntegrationRequestError(`window too large: ${MAX_PAGES} pages read, still not at the end`);
      }
      const batch: IHyperliquidCandle[] = await candleSnapshot(this.env.HYPERLIQUID_INFO_URL, {
        coin: window.coin, interval: window.interval, startTime: cursor, endTime,
      });
      const lastOpen: number = Math.max(-1, ...batch.map((c) => c.t));
      if (lastOpen < cursor) break; // empty page or no progress
      all.push(...batch);
      if (lastOpen + step > endTime) break; // no further full candle can exist
      cursor = lastOpen + 1;
      if (cursor > endTime) break;
    }
    return all;
  }

  // transforms HyperLiquid's candles to our candle's type IN ORDER AS IT WENT (in time)
  private toWindowCandles(raw: IHyperliquidCandle[], window: ICandleWindow): ICandle[] {
    const now: number = Date.now();
    const byTime = new Map<number, ICandle>();
    for (const c of raw) {
      if (c.T >= now) continue; // still open: its close is not final
      const candle: ICandle = toCandle(c);
      if (candle.time >= window.begin && candle.time <= window.end) byTime.set(candle.time, candle);
    }
    return [...byTime.values()].sort((a, b) => a.time - b.time);
  }
}
