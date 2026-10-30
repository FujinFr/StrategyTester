// Where the candles come from. Crypto only: the Nasdaq CSV is gone. Until a crypto source
// is plugged in here (Hyperliquid `candleSnapshot`, see TODO.md), every read fails with an
// explicit 503 instead of backtesting on nothing. This is the ONLY file that changes then.
import { Injectable } from '@nestjs/common';
import { MarketDataUnavailableError } from '../errors/market-data.errors';
import type { ICandle, ICandleWindow } from '../interfaces/candle.interface';

@Injectable()
export class MarketDataRepository {
  /** Candles of the window, sorted by time ascending. */
  async findCandles(window: ICandleWindow): Promise<ICandle[]> {
    throw new MarketDataUnavailableError(
      `no crypto market data source configured yet (window ${window.begin} → ${window.end})`);
  }
}
