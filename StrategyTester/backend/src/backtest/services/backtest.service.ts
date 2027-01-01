// The computation: candles of the window (market-data) → engine → result, for one coin or several, one rule or several.
import { Injectable } from '@nestjs/common';
import { isoDate } from '../../common/utils/iso-date';
import { InvalidUserValueError } from '../../engine/errors/engine.errors';
import { EngineService } from '../../engine/services/engine.service';
import { CANDLE_STRIDE, type IBacktestResult, type IEngineRuleParams } from '../../engine/interfaces/engine.interface';
import { MarketDataRequestError, MarketDataUnavailableError } from '../../market-data/errors/market-data.errors';
import { CANDLE_INTERVAL_MS, type ICandleWindow, type TCandleInterval } from '../../market-data/interfaces/candle.interface';
import type { IFundingRate } from '../../market-data/interfaces/funding.interface';
import { MarketDataService } from '../../market-data/services/market-data.service';
import { BUY_AND_HOLD_RULE, type IBacktestReport, type IBacktestRequest, type IMarketRequest, type IRuleBacktestRequest } from '../interfaces/backtest.interface';
import { MAX_COMPARISON_MS, type ICoinResult, type IComparison, type IComparisonRequest } from '../interfaces/comparison.interface';
import type { IDcaReport, IDcaRequest, IDcaRun, IPurchase } from '../interfaces/dca.interface';
import { FOLLOWED_CAPITAL, WARMUP_CANDLES, type IFollowReport, type IFollowRequest } from '../interfaces/follow.interface';
import type { IFundedMarket, IFundingEffect, TFundedMarket, TFundingReport } from '../interfaces/funding.interface';
import { WIPED_OUT, type IPortfolio, type IPortfolioRequest, type TRuleRun } from '../interfaces/portfolio.interface';
import { isAboutThisCoin, summarizeComparison } from '../utils/comparison.utils';
import { dcaFunding, firstUnpricedCandle, planPurchases, runPurchases } from '../utils/dca.utils';
import { lastClosedCandle, toFollowReport, withDistinctLastClose } from '../utils/follow.utils';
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

  /**
   * What a rule did since an instant, and where it stands now. The backtest starts well before, for the indicators, and includes the
   * candle still open: the signal of the last closed candle is executed at its open, and its close is the current price.
   */
  async followRule({ market, since, ...rule }: IFollowRequest): Promise<IFollowReport> {
    const step: number = CANDLE_INTERVAL_MS[market.interval] / 1000;
    const begin: number = Math.max(0, since - WARMUP_CANDLES * step);
    const candles: Float64Array = withDistinctLastClose(await this.marketDataService.findFlatCandlesUpToNow({ ...market, begin }));
    const start: number = lastClosedCandle(candles, Math.min(since, Date.now() / 1000), step); // the clock of a browser may be ahead
    if (start === -1) {
      throw new MarketDataRequestError(`Hyperliquid has no ${market.interval} candle of ${market.coin} from before ${isoDate(since)}: it only keeps the last 5,000. Follow the strategy again to start from today.`);
    }
    const params: IEngineRuleParams = { ...rule, initialCapital: FOLLOWED_CAPITAL };
    // refused here when its indicators were not ready yet at that instant: it would look out of the market
    await this.engineService.runRule(candles.subarray(0, (start + 1) * CANDLE_STRIDE), params);
    const result: IBacktestResult = await this.engineService.runRule(candles, params);
    if (!isSolvent(result.equity)) throw new InvalidUserValueError(WIPED_OUT);
    return toFollowReport(candles, start, result, await this.hold(candles, params));
  }

  /** The result of the strategy, next to buying and holding, and what the funding changes to both. */
  private async toReport(candles: Float64Array, request: IMarketRequest, result: IBacktestResult): Promise<IBacktestReport> {
    const holding: IBacktestResult = await this.hold(candles, request);
    const effectOn = ({ trades, metrics }: IBacktestResult, market: IFundedMarket): IFundingEffect => (
      applyFunding({ trades, totalReturnPct: metrics.totalReturnPct }, market, request.initialCapital)
    );
    const { market, error }: TFundedMarket = await this.findFundedMarket(candles, request.window);
    const funding: TFundingReport = market
      ? { strategy: effectOn(result, market), buyAndHold: effectOn(holding, market), error: null }
      : { strategy: null, buyAndHold: null, error };
    return { ...result, buyAndHold: { metrics: holding.metrics, equity: holding.equity }, funding };
  }

  /** Buying at the start and holding, on the account of the request. */
  private hold(candles: Float64Array, { initialCapital, feeBps, slippageBps }: Omit<IEngineRuleParams, 'ruleJson'>): Promise<IBacktestResult> {
    return this.engineService.runRule(candles, { initialCapital, feeBps, slippageBps, ruleJson: BUY_AND_HOLD_RULE });
  }

  /** Never fails because of Hyperliquid: the report is worth reading without the funding. */
  private async findFundedMarket(candles: Float64Array, { coin, interval }: ICandleWindow): Promise<TFundedMarket> {
    const begin: number = candles[0]!;
    const end: number = closeOfLastCandle(candles, interval);
    try {
      const rates: IFundingRate[] = await this.marketDataService.findFundingRates(coin, begin, end);
      const problem: string | null = missingFundingProblem(rates, begin, end);
      return problem === null ? { market: { candles, end, rates }, error: null } : { market: null, error: problem };
    } catch (error) {
      if (!(error instanceof MarketDataUnavailableError)) throw error;
      return { market: null, error: error.message };
    }
  }

  /** The same amount put in every few days, next to the whole sum put in on the first day. */
  async runDca({ window, amount, everyDays, feeBps, slippageBps }: IDcaRequest): Promise<IDcaReport> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(window);
    const unpriced: number = firstUnpricedCandle(candles);
    if (unpriced !== -1) throw new InvalidUserValueError(`candle ${unpriced}: prices must be > 0`);
    const end: number = closeOfLastCandle(candles, window.interval);
    const cost: number = (feeBps + slippageBps) / 10_000;
    const purchases: IPurchase[] = planPurchases(candles, amount, everyDays);
    const invested: number = amount * purchases.length;
    const atOnce: IPurchase[] = [{ index: 0, amount: invested }];
    const { outcome: plan, curve }: IDcaRun = runPurchases(candles, purchases, cost, end);
    const { outcome: lumpSum }: IDcaRun = runPurchases(candles, atOnce, cost, end);
    const { market, error }: TFundedMarket = await this.findFundedMarket(candles, window);
    const funding: TFundingReport = market
      ? {
        strategy: dcaFunding(market, purchases, cost, plan.finalValue),
        buyAndHold: dcaFunding(market, atOnce, cost, lumpSum.finalValue),
        error: null,
      }
      : { strategy: null, buyAndHold: null, error };
    return { invested, purchases: purchases.length, plan, lumpSum, curve, funding };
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
      if (!isSolvent(equity)) return { coin, metrics: null, holdingPct: null, error: WIPED_OUT };
      const holding: IBacktestResult = await this.hold(candles, request);
      return { coin, metrics, holdingPct: holding.metrics.totalReturnPct, error: null };
    } catch (error) {
      if (!isAboutThisCoin(error)) throw error;
      return { coin, metrics: null, holdingPct: null, error: error.message };
    }
  }

  /** Several rules on the same candles, fetched once, one rule at a time. */
  async runPortfolio({ rulesJson, window, ...account }: IPortfolioRequest): Promise<IPortfolio> {
    const candles: Float64Array = await this.marketDataService.findFlatCandles(window);
    const runs: TRuleRun[] = [];
    for (const ruleJson of rulesJson) {
      runs.push(await this.tryRule(candles, { ...account, ruleJson }));
    }
    const portfolio: Omit<IPortfolio, 'buyAndHold'> = buildPortfolio(runs);
    if (portfolio.combined === null) return { ...portfolio, buyAndHold: null };
    const { metrics, equity }: IBacktestResult = await this.hold(candles, account);
    return { ...portfolio, buyAndHold: { metrics, equity } };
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

/** Unix seconds. */
function closeOfLastCandle(candles: Float64Array, interval: TCandleInterval): number {
  return candles[candles.length - CANDLE_STRIDE]! + CANDLE_INTERVAL_MS[interval] / 1000;
}
