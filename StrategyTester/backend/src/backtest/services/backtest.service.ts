// The computation: candles of the window (market-data) → engine → result, for one coin or several, one rule or several.
import { Injectable } from '@nestjs/common';
import { EngineService } from '../../engine/services/engine.service';
import type { IBacktestResult, IEngineRuleParams } from '../../engine/interfaces/engine.interface';
import { MarketDataUnavailableError } from '../../market-data/errors/market-data.errors';
import { MarketDataService } from '../../market-data/services/market-data.service';
import { BUY_AND_HOLD_RULE, type IBacktestReport, type IBacktestRequest, type IRuleBacktestRequest } from '../interfaces/backtest.interface';
import { MAX_COMPARISON_MS, type ICoinResult, type IComparison, type IComparisonRequest } from '../interfaces/comparison.interface';
import { WIPED_OUT, type IPortfolio, type IPortfolioRequest, type TRuleRun } from '../interfaces/portfolio.interface';
import { isAboutThisCoin, summarizeComparison } from '../utils/comparison.utils';
import { buildPortfolio, isAboutThisRule, isSolvent } from '../utils/portfolio.utils';

@Injectable()
export class BacktestService {
  constructor(
    private readonly marketDataService: MarketDataService,
    private readonly engineService: EngineService,
  ) {}

  async run(request: IBacktestRequest): Promise<IBacktestReport> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(request.window);
    return this.withBuyAndHold(candles, request, await this.engineService.run(candles, request));
  }

  /** Voie B: same candle path, the rule JSON goes to the engine untouched. */
  async runRule(request: IRuleBacktestRequest): Promise<IBacktestReport> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(request.window);
    return this.withBuyAndHold(candles, request, await this.engineService.runRule(candles, request));
  }

  private async withBuyAndHold(
    candles: Float64Array, { initialCapital, feeBps, slippageBps }: Omit<IEngineRuleParams, 'ruleJson'>, result: IBacktestResult,
  ): Promise<IBacktestReport> {
    const { metrics, equity }: IBacktestResult = await this.engineService.runRule(
      candles, { initialCapital, feeBps, slippageBps, ruleJson: BUY_AND_HOLD_RULE },
    );
    return { ...result, buyAndHold: { metrics, equity } };
  }

  /** The same rule on every coin, one by one: neither Hyperliquid nor the engine is asked in parallel. */
  async compareRule({ coins, window, ...rule }: IComparisonRequest): Promise<IComparison> {
    const deadline: number = Date.now() + MAX_COMPARISON_MS;
    const results: ICoinResult[] = [];
    for (const coin of coins) {
      if (Date.now() > deadline) {
        throw new MarketDataUnavailableError(`comparison stopped after ${results.length} coins: too slow, ask for fewer coins or a shorter window`);
      }
      results.push(await this.runRuleOnCoin({ ...rule, window: { ...window, coin } }));
    }
    return summarizeComparison(results);
  }

  private async runRuleOnCoin(request: IRuleBacktestRequest): Promise<ICoinResult> {
    const { coin }: { coin: string } = request.window;
    try {
      const candles: Float64Array = await this.marketDataService.findFlatCandles(request.window);
      const { metrics }: IBacktestResult = await this.engineService.runRule(candles, request);
      return { coin, metrics, error: null };
    } catch (error) {
      if (!isAboutThisCoin(error)) throw error;
      return { coin, metrics: null, error: error.message };
    }
  }

  /** Several rules on the same candles, fetched once, one rule at a time. */
  async runPortfolio({ rulesJson, window, ...account }: IPortfolioRequest): Promise<IPortfolio> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(window);
    const runs: TRuleRun[] = [];
    for (const ruleJson of rulesJson) {
      runs.push(await this.tryRule(candles, { ...account, ruleJson }));
    }
    return buildPortfolio(runs);
  }

  private async tryRule(candles: Float64Array, params: IEngineRuleParams): Promise<TRuleRun> {
    try {
      const result: IBacktestResult = await this.engineService.runRule(candles, params);
      return isSolvent(result.equity) ? { result, error: null } : { result: null, error: WIPED_OUT };
    } catch (error) {
      if (!isAboutThisRule(error)) throw error;
      return { result: null, error: error.message };
    }
  }
}
