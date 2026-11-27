// The computation: candles of the window (market-data) → engine → result.
import { Injectable } from '@nestjs/common';
import { EngineService } from '../../engine/services/engine.service';
import type { IBacktestResult } from '../../engine/interfaces/engine.interface';
import { MarketDataService } from '../../market-data/services/market-data.service';
import type { IBacktestRequest, IRuleBacktestRequest } from '../interfaces/backtest.interface';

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

  /** Voie B: same candle path, the rule JSON goes to the engine untouched. */
  async runRule(request: IRuleBacktestRequest): Promise<IBacktestResult> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(request.window);
    return this.engineService.runRule(candles, request);
  }
}
