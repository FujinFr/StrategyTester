// Where the candles come from: Hyperliquid `candleSnapshot`, at the window's interval (the engine
// deduces periods/year from the candle spacing). This is the ONLY file that knows the source.
import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import { IntegrationRequestError } from '../../integrations/common/errors/integration.errors';
import type { IHyperliquidCandle, IHyperliquidPerp } from '../../integrations/hyperliquid/interfaces/hyperliquid.interface';
import { candleSnapshot } from '../../integrations/hyperliquid/POST/info/candle-snapshot';
import { meta } from '../../integrations/hyperliquid/POST/info/meta';
import { metaAndAssetCtxs } from '../../integrations/hyperliquid/POST/info/meta-and-asset-ctxs';
import { MarketDataRequestError, MarketDataUnavailableError } from '../errors/market-data.errors';
import { CANDLE_INTERVAL_MS, type ICandle, type ICandleWindow } from '../interfaces/candle.interface';
import type { ICoin } from '../interfaces/coin.interface';
import { toCandle, windowCoverageProblem } from '../utils/candles.utils';
import { toCoins } from '../utils/coins.utils';

/** Safety net: reaching it is an error, never a silently truncated history. */
const MAX_PAGES = 50;
/** How long the list of Hyperliquid coins is trusted before being fetched again. */
const COIN_LIST_TTL_MS = 3_600_000;
/** The volumes only rank the coins: a few minutes late changes nothing, and visitors do not use up the Hyperliquid quota. */
const VOLUMES_TTL_MS = 300_000;

@Injectable()
export class MarketDataRepository {
  /** Cached coin list (null = never fetched); a failed fetch is not cached. */
  private coins: { names: Set<string>; expiresAt: number } | null = null;

  /** Same for the volumes. */
  private volumes: { coins: ICoin[]; expiresAt: number } | null = null;

  constructor(@Inject(ENV) private readonly env: Env) {}

  /**
   * Closed candles of the window at its interval, sorted by time ascending, bounds included.
   * Unknown coin, empty or truncated window → MarketDataRequestError (400); source down → 503.
   */
  async findCandles(window: ICandleWindow): Promise<ICandle[]> {
    const raw: IHyperliquidCandle[] = await this.readCandles(window);
    const now: number = Date.now();
    // the close of a candle still open is not final
    const candles: ICandle[] = toWindowCandles(raw.filter((c) => c.T < now), window);
    const problem: string | null = windowCoverageProblem(candles, window);
    if (problem !== null) throw new MarketDataRequestError(problem);
    return candles;
  }

  /** The same up to now, the candle still open included: its close is the current price. May start after `begin`, or be empty: the caller checks. */
  async findCandlesUpToNow(market: Omit<ICandleWindow, 'end'>): Promise<ICandle[]> {
    const window: ICandleWindow = { ...market, end: Math.floor(Date.now() / 1000) };
    return toWindowCandles(await this.readCandles(window), window);
  }

  /** The coins that trade now, most traded first; source down → 503. */
  async findCoins(): Promise<ICoin[]> {
    if (this.volumes === null || Date.now() >= this.volumes.expiresAt) {
      this.volumes = { coins: await this.fetchCoins(), expiresAt: Date.now() + VOLUMES_TTL_MS };
    }
    return this.volumes.coins;
  }

  private async fetchCoins(): Promise<ICoin[]> {
    try {
      const perps: IHyperliquidPerp[] = await metaAndAssetCtxs(this.env.HYPERLIQUID_INFO_URL);
      return toCoins(perps);
    } catch (error) {
      if (error instanceof IntegrationRequestError) throw new MarketDataUnavailableError(error.message);
      throw error;
    }
  }

  private async readCandles(window: ICandleWindow): Promise<IHyperliquidCandle[]> {
    try {
      await this.assertKnownCoin(window.coin);
      return await this.fetchAllPages(window);
    } catch (error) {
      if (error instanceof IntegrationRequestError) throw new MarketDataUnavailableError(error.message);
      throw error;
    }
  }

  /** Hyperliquid answers an unknown coin with HTTP 500 "null": check the listed coins first. */
  private async assertKnownCoin(coin: string): Promise<void> {
    if (this.coins === null || Date.now() >= this.coins.expiresAt) {
      const names: string[] = await meta(this.env.HYPERLIQUID_INFO_URL);
      this.coins = { names: new Set(names), expiresAt: Date.now() + COIN_LIST_TTL_MS };
    }
    if (!this.coins.names.has(coin)) {
      throw new MarketDataRequestError(`unknown coin ${coin}: not listed by Hyperliquid`);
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
}

// transforms HyperLiquid's candles to our candle's type IN ORDER AS IT WENT (in time)
function toWindowCandles(raw: IHyperliquidCandle[], window: ICandleWindow): ICandle[] {
  const byTime = new Map<number, ICandle>();
  for (const c of raw) {
    const candle: ICandle = toCandle(c);
    if (candle.time >= window.begin && candle.time <= window.end) byTime.set(candle.time, candle);
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}
