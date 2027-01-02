/*
Traduciton des types c++ ==> java ==> en typescript
*/

/** POST /api/backtest (Voie A): the market part (shared with Voie B) + a predefined strategy. */
export interface BacktestRequest extends MarketRequest {
  strategyId: number,
  params: number[]
};

// double totalReturnPct, double cagrPct, double sharpe, double maxDDPct, double winRatePct, double profitFactor, int numTrades
export interface MetricsDto {
  totalReturnPct: number,
  cagrPct: number,
  sharpe: number,
  maxDDPct: number,
  winRatePct: number,
  profitFactor: number,
  numTrades: number
};

//long time, double equity
export interface EquityPoint {
  time: number,
  equity: number
}

//     public enum Side { 
//        LONG,
//        SHORT,
//        FLAT
//    };
export type Side = "LONG" | "SHORT" | "FLAT";
// Side side, long entryTime, double entryPrice, long exitTime, double exitPrice, double returnPct
export interface TradeDto {
  side: Side,
  entryTime: number,
  entryPrice: number,
  exitTime: number,
  exitPrice: number,
  returnPct: number
};

// MetricsDto metrics, List<EquityPoint> equity, List<TradeDto> trades
export interface BacktestResponse {
  metrics: MetricsDto,
  equity: EquityPoint[],
  trades: TradeDto[],
  /** Buying at the start and holding, on the same candles. Absent from a report opened before the API gave it (the browser keeps the page's state). */
  buyAndHold?: BuyAndHold,
  /** Absent from an older report, like buyAndHold. */
  funding?: Funding
};

/** What the funding of the perp changes to a result (mirror of FundingEffectDto). */
export interface FundingEffect {
  /** In quote currency; negative when more was received than paid. */
  paid: number,
  totalReturnPct: number
};

/** Mirror of FundingDto: the effect on the strategy and on buying and holding, or why it is not known. */
export type Funding =
  | { strategy: FundingEffect, buyAndHold: FundingEffect, error: null }
  | { strategy: null, buyAndHold: null, error: string };

/** What was tested: kept with the result, so that the report says it and the other tools can start from it. */
export interface TestedStrategy {
  name: string,
  rule: Rule,
  market: MarketRequest
};

/** What the results page receives. `tested` is absent from a report opened before it existed. */
export type BacktestReport = BacktestResponse & { tested?: TestedStrategy };

export interface BuyAndHold {
  metrics: MetricsDto,
  equity: EquityPoint[]
};


// ── Voie B (rule built from text) ─────────────────────────────────────────────

/** Market part shared by Voie A and Voie B requests (mirror of backend BacktestMarketDto). */
/** Candle intervals accepted by the backend (mirror of CANDLE_INTERVALS in candle.interface.ts). */
export const CANDLE_INTERVALS = ['15m', '1h', '4h', '1d'] as const;
export type CandleInterval = (typeof CANDLE_INTERVALS)[number];

export interface MarketRequest {
  coin: string,
  interval: CandleInterval,
  initialCapital: number,
  feeBps: number,
  /** Gap between the candle price and the price really paid, charged on entry and exit. */
  slippageBps: number,
  beginTime: number,
  endTime: number
};

/** POST /api/backtest/rule — the rule travels as JSON text (mirror of CreateRuleBacktestDto). */
export interface RuleBacktestRequest extends MarketRequest {
  ruleJson: string
};

/** A node of the rule AST: always {"type": ..., ...params} (schema/strategy-rule.schema.json). */
export interface RuleNode {
  type: string,
  [param: string]: unknown
};

export interface Rule {
  version: number,
  name?: string,
  description?: string,
  long: RuleNode,
  short?: RuleNode
};

/** POST /api/strategy/parse response (mirror of ParsedRuleResponseDto). */
export interface ParsedRule {
  rule: Rule,
  attempts: number
};

/** The market inputs as typed in the form (strings, dates YYYY-MM-DD). */
export interface MarketFieldsValue {
  coin: string,
  interval: CandleInterval,
  beginDate: string,
  endDate: string,
  initialCapital: string,
  feeBps: string,
  slippageBps: string
};

/** What a check is opened with from a report or from the rule page; nothing when opened from its tab. */
export interface CheckStart {
  rule?: Rule,
  /** As last typed or tested, so that the check runs in the same conditions. */
  market?: MarketFieldsValue
};

// ── One rule on several coins ─────────────────────────────────────────────────

/** POST /api/backtest/rule/compare (mirror of CompareRuleDto): 2 to 10 coins, each once. */
export interface CompareRuleRequest extends Omit<RuleBacktestRequest, 'coin'> {
  coins: string[]
};

/** The figures of a coin, or why it has none. */
export type CoinResult =
  | { coin: string, metrics: MetricsDto, holdingPct: number, error: null }
  | { coin: string, metrics: null, holdingPct: null, error: string };

/** Mirror of ComparisonResponseDto: the summary covers the tested coins only, null when there is none. */
export interface ComparisonResponse {
  coins: CoinResult[],
  medianReturnPct: number | null,
  winningCoinsPct: number | null,
  /** Share of the tested coins on which the rule earned more than buying and holding. */
  beatingHoldingPct: number | null
};

/** GET /api/market-data/coins, most traded first (mirror of CoinDto). */
export interface CoinDto {
  coin: string,
  /** Over the last 24 hours. */
  dayVolumeUsd: number,
  /** Share of the position the longs pay to the shorts every hour; below zero the shorts pay. Null when unknown, like the next ones. */
  hourlyFundingRate: number | null,
  /** Value of the open long positions, which is also that of the short ones. */
  openInterestUsd: number | null,
  dayChangePct: number | null
};

/** One hour of GET /api/market-data/open-interest (mirror of OpenInterestPointDto). */
export interface OpenInterestPoint {
  /** Start of the hour, Unix seconds. */
  time: number,
  /** Open positions in coins, one side only. */
  coins: number,
  markPrice: number
};

export interface OpenInterestHistory {
  /** False when the server has no database: nothing will ever come. */
  isRecording: boolean,
  /** Oldest first; an hour that was missed is absent. */
  points: OpenInterestPoint[]
};

// ── Several rules on one coin ─────────────────────────────────────────────────

/** POST /api/backtest/rule/portfolio (mirror of PortfolioRuleDto): 2 to 10 rules as JSON texts, each once. */
export interface PortfolioRequest extends MarketRequest {
  rulesJson: string[]
};

/** The figures of a rule, or why it has none. */
export type RuleResult =
  | { metrics: MetricsDto, error: null }
  | { metrics: null, error: string };

/** Mirror of PortfolioMetricsDto: a sum of accounts has no trades of its own. */
export type PortfolioMetrics = Pick<MetricsDto, 'totalReturnPct' | 'maxDDPct' | 'sharpe'>;

/** Mirror of PortfolioResponseDto: `rules` and `correlations` follow the order asked. */
export interface PortfolioResponse {
  rules: RuleResult[],
  /** Rule i against rule j, in [-1, 1]; null when it does not exist. */
  correlations: (number | null)[][],
  /** Rule i with the first one, half of the capital each; null for the first, and when one of the two was not tested or never traded. */
  withFirst: (PortfolioMetrics | null)[],
  /** The capital split equally between the tested rules, never rebalanced; null when none was tested. */
  combined: { metrics: PortfolioMetrics, equity: EquityPoint[] } | null,
  /** The whole capital in the coin; null with `combined`. */
  buyAndHold: BuyAndHold | null
};

// ── Regular purchases ─────────────────────────────────────────────────────────

/** POST /api/backtest/dca (mirror of DcaDto). */
export interface DcaRequest extends Omit<MarketRequest, 'initialCapital'> {
  /** Put in at each purchase, costs included. */
  amount: number,
  everyDays: number
};

/** Mirror of DcaOutcomeDto. */
export interface DcaOutcome {
  finalValue: number,
  totalReturnPct: number,
  /** Each purchase counted from its own date; null under 30 days. */
  annualReturnPct: number | null,
  /** Furthest below the money put in so far. */
  worstLossPct: number,
  averagePrice: number | null
};

/** Mirror of DcaResponseDto. In `funding`, `strategy` is the plan and `buyAndHold` the lump sum. */
export interface DcaResponse {
  invested: number,
  purchases: number,
  plan: DcaOutcome,
  lumpSum: DcaOutcome,
  curve: { time: number, invested: number, value: number }[],
  funding: Funding
};

// ── A rule followed as it goes ────────────────────────────────────────────────

/** What a rule is followed on: no dates, no capital. */
export type FollowedMarket = Pick<MarketRequest, 'coin' | 'interval' | 'feeBps' | 'slippageBps'>;

/** POST /api/backtest/rule/follow (mirror of FollowRuleDto). */
export interface FollowRequest extends FollowedMarket {
  ruleJson: string,
  /** Unix seconds. */
  since: number
};

/** Mirror of OpenPositionDto: `returnPct` as if it were closed now. */
export type OpenPosition = Pick<TradeDto, 'side' | 'entryTime' | 'entryPrice' | 'returnPct'>;

/** Mirror of FollowResponseDto: what the rule did since then. */
export interface FollowResponse {
  price: number,
  /** null: out of the market. */
  position: OpenPosition | null,
  returnPct: number,
  holdingPct: number,
  /** Closed since then. */
  trades: TradeDto[],
  equity: EquityPoint[],
  holdingEquity: EquityPoint[]
};
