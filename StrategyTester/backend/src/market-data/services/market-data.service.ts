// Candles for a window: read from the source, then translated into whatever the caller needs
// (domain objects for the API, the flat C ABI layout for the engine).
import { Injectable } from '@nestjs/common';
import type { ICandle, ICandleWindow } from '../interfaces/candle.interface';
import type { ICoin } from '../interfaces/coin.interface';
import type { IFundingRate } from '../interfaces/funding.interface';
import type { IOpenInterestHistory } from '../interfaces/open-interest.interface';
import { FundingRepository } from '../repositories/funding.repository';
import { MarketDataRepository } from '../repositories/market-data.repository';
import { OpenInterestRepository } from '../repositories/open-interest.repository';
import { toFlatCandles } from '../utils/candles.utils';

@Injectable()
export class MarketDataService {
  constructor(
    private readonly marketData: MarketDataRepository,
    private readonly funding: FundingRepository,
    private readonly openInterest: OpenInterestRepository,
  ) {}

  findCandles(window: ICandleWindow): Promise<ICandle[]> {
    return this.marketData.findCandles(window);
  }

  findCoins(): Promise<ICoin[]> {
    return this.marketData.findCoins();
  }

  /** The open interest of a coin, hour by hour, as this server recorded it. */
  findOpenInterestHistory(coin: string): Promise<IOpenInterestHistory> {
    return this.openInterest.findHistory(coin);
  }

  async findFlatCandles(window: ICandleWindow): Promise<Float64Array> {
    const candles: ICandle[] = await this.marketData.findCandles(window);
    return toFlatCandles(candles);
  }

  /** Up to now, the candle still open included; may start after `begin`, or be empty. */
  async findFlatCandlesUpToNow(market: Omit<ICandleWindow, 'end'>): Promise<Float64Array> {
    const candles: ICandle[] = await this.marketData.findCandlesUpToNow(market);
    return toFlatCandles(candles);
  }

  /** Funding payments of a perp between two instants (Unix seconds, both included), oldest first. */
  findFundingRates(coin: string, begin: number, end: number): Promise<IFundingRate[]> {
    return this.funding.findRates(coin, begin, end);
  }
}
