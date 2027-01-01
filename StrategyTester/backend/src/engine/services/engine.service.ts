// ≈ EngineBridge.java: allocate the output buffers, ONE native call (async, off the event loop) (v1 run_backtest or
// v2 run_backtest_rule), code ≠ 0 → typed error,
// then translate the flat buffers (engine-output.utils).
//
//   candles (6×n) ──► run_backtest ──► out_equity (n)
//                                     out_trades (6×maxTrades) + out_n_trades
//                                     out_metrics (8)
//
// max_trades = n: a position lasts at least one bar, so n candles can never close more than n trades
// (NUM-07: n/2 used to drop trades silently while the engine answered ST_OK).
import { Injectable } from '@nestjs/common';
import { EngineError, EngineInternalError, InvalidCandleLayoutError, isCallerFault } from '../errors/engine.errors';
import {
  CANDLE_STRIDE, ERROR_CAP, EngineCode, IBacktestResult, IEngineRuleParams, IEngineRunParams, MAX_CANDLES,
  METRICS_LEN, TRADE_STRIDE,
} from '../interfaces/engine.interface';
import { engineDuration, timed, type Outcome } from '../../metrics/metrics';
import { NativeEngineProvider } from '../providers/native-engine.provider';
import { decodeCString, readEquity, readMetrics, readTrades } from '../utils/engine-output.utils';

interface IOutputBuffers {
  equity: Float64Array;
  trades: Float64Array;
  nTrades: Int32Array;
  metrics: Float64Array;
  maxTrades: number;
}

@Injectable()
export class EngineService {
  constructor(private readonly native: NativeEngineProvider) {}

  /** Voie A (contract v1): strategy_id + params. */
  async run(candles: Float64Array, run: IEngineRunParams): Promise<IBacktestResult> {
    const n = candleCount(candles);
    const out = allocateOutputs(n);
    const params = Float64Array.from(run.params);
    const rc = await callNative('run_backtest', () => this.native.runBacktest(candles, n, run.strategyId, params,
      params.length, out.equity, out.trades, out.maxTrades, out.nTrades, out.metrics, run.initialCapital, costBps(run)));
    if (rc !== EngineCode.OK) {
      throw EngineError.forCode(rc);
    }
    return readResult(candles, out);
  }

  /** Voie B (contract v2): the rule JSON crosses koffi as a string; the C++ parses and evaluates it. */
  async runRule(candles: Float64Array, rule: IEngineRuleParams): Promise<IBacktestResult> {
    const n = candleCount(candles);
    const out = allocateOutputs(n);
    const error = new Uint8Array(ERROR_CAP);
    const rc = await callNative('run_backtest_rule', () => this.native.runBacktestRule(candles, n, rule.ruleJson,
      out.equity, out.trades, out.maxTrades, out.nTrades, out.metrics, rule.initialCapital, costBps(rule),
      error, ERROR_CAP));
    if (rc !== EngineCode.OK) {
      throw EngineError.forCode(rc, decodeCString(error));
    }
    return readResult(candles, out);
  }
}

/** Both are a share of the amount traded, on each side of a trade: the engine takes them as one fee (C ABI unchanged). */
function costBps({ feeBps, slippageBps }: Pick<IEngineRunParams, 'feeBps' | 'slippageBps'>): number {
  return feeBps + slippageBps;
}

/** Number of candles in the flat buffer; refuses a broken layout or an oversized window. */
function candleCount(candles: Float64Array): number {
  if (candles.length % CANDLE_STRIDE !== 0) {
    throw new InvalidCandleLayoutError('length of candles is not % 6');
  }
  const n = candles.length / CANDLE_STRIDE;
  if (n > MAX_CANDLES) {
    throw new InvalidCandleLayoutError(`too many candles: ${n} > ${MAX_CANDLES}, narrow the window`);
  }
  return n;
}

/** Only the native call is wrapped: the typed errors raised after it must pass through. */
async function callNative(symbol: string, call: () => Promise<number>): Promise<number> {
  try {
    return await timed((outcome, seconds) => engineDuration.observe({ function: symbol, outcome }, seconds), call, toOutcome);
  } catch (cause) {
    throw new EngineInternalError(`l'appel natif ${symbol} a echoue`, { cause });
  }
}

function toOutcome(code: number): Outcome {
  if (code === EngineCode.OK) return 'ok';
  return isCallerFault(code) ? 'rejected' : 'error';
}

function allocateOutputs(n: number): IOutputBuffers {
  const maxTrades = n;
  return {
    equity: new Float64Array(n),
    trades: new Float64Array(TRADE_STRIDE * maxTrades),
    nTrades: new Int32Array(1),
    metrics: new Float64Array(METRICS_LEN),
    maxTrades,
  };
}

function readResult(candles: Float64Array, out: IOutputBuffers): IBacktestResult {
  return {
    metrics: readMetrics(out.metrics),
    equity: readEquity(candles, out.equity),
    trades: readTrades(out.trades, Math.min(out.nTrades[0] ?? 0, out.maxTrades)),
  };
}
