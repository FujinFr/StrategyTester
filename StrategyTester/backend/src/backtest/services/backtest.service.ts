// The computation: candles of the window (market-data) → engine → result, for one coin or several, one rule or several.
import { Injectable } from '@nestjs/common';
import { EngineService } from '../../engine/services/engine.service';
import type { IBacktestResult, IEngineRuleParams } from '../../engine/interfaces/engine.interface';
import { MarketDataUnavailableError } from '../../market-data/errors/market-data.errors';
import { CANDLE_INTERVAL_MS } from '../../market-data/interfaces/candle.interface';
import type { IFundingRate } from '../../market-data/interfaces/funding.interface';
import { MarketDataService } from '../../market-data/services/market-data.service';
import { BUY_AND_HOLD_RULE, type IBacktestReport, type IBacktestRequest, type IMarketRequest, type IRuleBacktestRequest } from '../interfaces/backtest.interface';
import { MAX_COMPARISON_MS, type ICoinResult, type IComparison, type IComparisonRequest } from '../interfaces/comparison.interface';
import type { IFundingEffect, TFundingReport } from '../interfaces/funding.interface';
import { WIPED_OUT, type IPortfolio, type IPortfolioRequest, type TRuleRun } from '../interfaces/portfolio.interface';
import { isAboutThisCoin, summarizeComparison } from '../utils/comparison.utils';
import { applyFunding, missingFundingProblem } from '../utils/funding.utils';
import { buildPortfolio, isAboutThisRule, isSolvent } from '../utils/portfolio.utils';

@Injectable()
export class BacktestService {
  constructor(
    private readonly marketDataService: MarketDataService,
    private readonly engineService: EngineService,
  ) {}

  async run(request: IBacktestRequest): Promise<IBacktestReport> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(request.window);
    return this.toReport(candles, request, await this.engineService.run(candles, request));
  }

  /** Voie B: same candle path, the rule JSON goes to the engine untouched. */
  async runRule(request: IRuleBacktestRequest): Promise<IBacktestReport> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(request.window);
    return this.toReport(candles, request, await this.engineService.runRule(candles, request));
  }

  /** The result of the strategy, next to buying and holding, and what the funding changes to both. */
  private async toReport(candles: Float64Array, request: IMarketRequest, result: IBacktestResult): Promise<IBacktestReport> {
    const { initialCapital, feeBps, slippageBps }: IMarketRequest = request;
    const holding: IBacktestResult = await this.engineService.runRule(
      candles, { initialCapital, feeBps, slippageBps, ruleJson: BUY_AND_HOLD_RULE },
    );
    const funding: TFundingReport = await this.findFunding(candles, request, result, holding);
    return { ...result, buyAndHold: { metrics: holding.metrics, equity: holding.equity }, funding };
  }

  /** Never fails because of Hyperliquid: the report is worth reading without the funding. */
  private async findFunding(
    candles: Float64Array, { window, initialCapital }: IMarketRequest, result: IBacktestResult, holding: IBacktestResult,
  ): Promise<TFundingReport> {
    const begin: number = result.equity[0]!.time;
    const end: number = result.equity[result.equity.length - 1]!.time + CANDLE_INTERVAL_MS[window.interval] / 1000;
    try {
      const rates: IFundingRate[] = await this.marketDataService.findFundingRates(window.coin, begin, end);
      const problem: string | null = missingFundingProblem(rates, begin, end);
      if (problem !== null) return { strategy: null, buyAndHold: null, error: problem };
      const effectOn = ({ trades, metrics }: IBacktestResult): IFundingEffect => (
        applyFunding({ trades, totalReturnPct: metrics.totalReturnPct }, { candles, end, rates }, initialCapital)
      );
      return { strategy: effectOn(result), buyAndHold: effectOn(holding), error: null };
    } catch (error) {
      if (!(error instanceof MarketDataUnavailableError)) throw error;
      return { strategy: null, buyAndHold: null, error: error.message };
    }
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
      const { metrics, equity }: IBacktestResult = await this.engineService.runRule(candles, request);
      return isSolvent(equity) ? { coin, metrics, error: null } : { coin, metrics: null, error: WIPED_OUT };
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
