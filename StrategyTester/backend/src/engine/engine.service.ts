// ≈ EngineBridge.java: allocate the output buffers, ONE native call, code ≠ 0 → typed error,
// then translate the flat buffers (engine-output.utils).
//
//   candles (6×n) ──► run_backtest ──► out_equity (n)
//                                     out_trades (6×maxTrades) + out_n_trades
//                                     out_metrics (8)
//
// Known debt kept as-is (same behaviour as Java): max_trades = n/2 truncates silently.
import { Injectable } from '@nestjs/common';
import { EngineError, EngineInternalError, InvalidCandleLayoutError } from './errors/engine.errors';
import {
  CANDLE_STRIDE, EngineCode, IBacktestResult, IEngineRunParams, MAX_CANDLES, METRICS_LEN, TRADE_STRIDE,
} from './interfaces/engine.interface';
import { NativeEngineProvider } from './providers/native-engine.provider';
import { readEquity, readMetrics, readTrades } from './utils/engine-output.utils';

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

  run(candles: Float64Array, run: IEngineRunParams): IBacktestResult {
    if (candles.length % CANDLE_STRIDE !== 0) {
      throw new InvalidCandleLayoutError('length of candles is not % 6');
    }
    const n = candles.length / CANDLE_STRIDE;
    if (n > MAX_CANDLES) {
      throw new InvalidCandleLayoutError(`too many candles: ${n} > ${MAX_CANDLES}, narrow the window`);
    }
    const out = allocateOutputs(n);
    const rc = this.callNative(candles, n, run, out);
    if (rc !== EngineCode.OK) {
      throw EngineError.forCode(rc);
    }
    return {
      metrics: readMetrics(out.metrics),
      equity: readEquity(candles, out.equity),
      trades: readTrades(out.trades, Math.min(out.nTrades[0] ?? 0, out.maxTrades)),
    };
  }

  /** Only the native call is wrapped: the typed errors raised after it must pass through. */
  private callNative(candles: Float64Array, n: number, run: IEngineRunParams, out: IOutputBuffers): number {
    const params = Float64Array.from(run.params);
    try {
      return this.native.runBacktest(candles, n, run.strategyId, params, params.length,
        out.equity, out.trades, out.maxTrades, out.nTrades, out.metrics, run.initialCapital, run.feeBps);
    } catch (cause) {
      throw new EngineInternalError("l'appel natif run_backtest a echoue", { cause });
    }
  }
}

function allocateOutputs(n: number): IOutputBuffers {
  const maxTrades = Math.trunc(n / 2);
  return {
    equity: new Float64Array(n),
    trades: new Float64Array(TRADE_STRIDE * maxTrades),
    nTrades: new Int32Array(1),
    metrics: new Float64Array(METRICS_LEN),
    maxTrades,
  };
}
