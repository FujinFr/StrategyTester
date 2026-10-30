// The computation: candles of the window (market-data) → engine → result.
import { Injectable } from '@nestjs/common';
import { EngineService } from '../engine/engine.service';
import type { IBacktestResult } from '../engine/interfaces/engine.interface';
import { MarketDataService } from '../market-data/market-data.service';
import type { IBacktestRequest } from './interfaces/backtest.interface';

@Injectable()
export class BacktestService {
  constructor(
    private readonly marketDataService: MarketDataService,
    private readonly engineService: EngineService,
  ) {}

  async run(request: IBacktestRequest): Promise<IBacktestResult> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(request.window);
    return this.engineService.run(candles, request);
  }
}
