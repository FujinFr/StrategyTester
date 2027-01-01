// Types and constants of the engine domain. Mirror of engine/include/engine_api.h
// (source of truth): change one, change both.

export const EngineCode = {
  OK: 0,
  USER_VALUE_INCORRECT: 1,
  UNKNOWN_STRAT: 2,
  PARAM_NOT_VALID: 3,
  INTERNAL_ERROR: 4,
  INVALID_RULE: 5,
} as const;

/** Size of the out_error buffer of run_backtest_rule (UTF-8, NUL included). */
export const ERROR_CAP = 1024;

/** Max size of a rule JSON in UTF-8 bytes — mirror of kMaxRuleBytes (engine/src/rules/parser/rule_parser.cpp). */
export const MAX_RULE_BYTES = 64 * 1024;

/** Layout sizes of the C ABI. */
export const CANDLE_STRIDE = 6;
export const TRADE_STRIDE = 6;
export const METRICS_LEN = 8;
/** Upper bound on candles per backtest: bounds memory (~80 bytes/candle across buffers) and the
 *  time the synchronous native call blocks the event loop. ~1 370 years of daily bars. */
export const MAX_CANDLES = 500_000;

/** Side as encoded in out_trades[6k]. */
export const SIDE_LONG = 1;
export const SIDE_SHORT = 2;

export enum ESide {
  LONG = 'LONG',
  SHORT = 'SHORT',
  FLAT = 'FLAT',
}

export interface ITrade {
  side: ESide;
  entryTime: number;
  entryPrice: number;
  exitTime: number;
  exitPrice: number;
  returnPct: number;
}

export interface IMetrics {
  totalReturnPct: number;
  cagrPct: number;
  sharpe: number;
  maxDDPct: number;
  winRatePct: number;
  profitFactor: number;
  numTrades: number;
}

export interface IEquityPoint {
  time: number;
  equity: number;
}

export interface IBacktestResult {
  metrics: IMetrics;
  equity: IEquityPoint[];
  trades: ITrade[];
}

/** What the engine needs to run one backtest, besides the candles. */
interface IEngineBaseParams {
  initialCapital: number;
  feeBps: number;
  /** Gap between the price of the candle and the price really paid; charged like a fee, on entry AND exit. */
  slippageBps: number;
}

/** What the engine needs to run one Voie A backtest, besides the candles. */
export interface IEngineRunParams extends IEngineBaseParams {
  strategyId: number;
  params: number[];
}

/** Signature of run_backtest once bound by koffi (12 params, order is sacred); runs on a worker thread. */
export type RunBacktestFn = (
  candles: Float64Array, n: number, strategyId: number,
  params: Float64Array, nParams: number,
  outEquity: Float64Array, outTrades: Float64Array, maxTrades: number,
  outNTrades: Int32Array, outMetrics: Float64Array,
  initialCapital: number, fee: number,
) => Promise<number>;

/** What run_backtest_rule needs besides the candles (contract v2, Voie B). */
export interface IEngineRuleParams extends IEngineBaseParams {
  /** Rule JSON conforming to schema/strategy-rule.schema.json, passed through untouched. */
  ruleJson: string;
}

/** Signature of run_backtest_rule once bound by koffi (12 params, order is sacred); runs on a worker thread. */
export type RunBacktestRuleFn = (
  candles: Float64Array, n: number, ruleJson: string,
  outEquity: Float64Array, outTrades: Float64Array, maxTrades: number,
  outNTrades: Int32Array, outMetrics: Float64Array,
  initialCapital: number, fee: number,
  outError: Uint8Array, errorCap: number,
) => Promise<number>;
