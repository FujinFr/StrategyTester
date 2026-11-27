// Candles for a window: read from the source, then translated into whatever the caller needs
// (domain objects for the API, the flat C ABI layout for the engine).
import { Injectable } from '@nestjs/common';
import type { ICandle, ICandleWindow } from '../interfaces/candle.interface';
import { MarketDataRepository } from '../repositories/market-data.repository';
import { toFlatCandles } from '../utils/candles.utils';

@Injectable()
export class MarketDataService {
  constructor(private readonly marketData: MarketDataRepository) {}

  findCandles(window: ICandleWindow): Promise<ICandle[]> {
    return this.marketData.findCandles(window);
  }

  async findFlatCandles(window: ICandleWindow): Promise<Float64Array> {
    const candles: ICandle[] = await this.marketData.findCandles(window);
    return toFlatCandles(candles);
  }
}
