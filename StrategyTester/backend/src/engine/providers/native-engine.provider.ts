// ≈ NativeEngine.java — the infrastructure edge: loads libstrategytester ONCE and binds
// run_backtest (v1) and run_backtest_rule (v2) with the exact signature of engine/include/engine_api.h.
//
//   Java FFM                         koffi
//   SymbolLookup.libraryLookup  →    koffi.load(path)
//   FunctionDescriptor.of(...)  →    lib.func('int run_backtest(...)')
//   Arena + MemorySegment       →    typed arrays passed directly; `_Out_` buffers are
//                                    written back into them after the call.
// Calls go through koffi's `.async` (libuv worker pool): a backtest no longer blocks the event
// loop. Safe because the engine keeps no mutable global state (TA-Lib init = C++11 local static).
// Doc: https://koffi.dev/functions#asynchronous-calls
// Doc: https://koffi.dev/functions · https://koffi.dev/pointers
import { Inject, Injectable } from '@nestjs/common';
import koffi, { LibraryHandle } from 'koffi';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import type { RunBacktestFn, RunBacktestRuleFn } from '../interfaces/engine.interface';

@Injectable()
export class NativeEngineProvider {
  readonly runBacktest: RunBacktestFn;
  readonly runBacktestRule: RunBacktestRuleFn;

  constructor(@Inject(ENV) env: Env) {
    const lib: LibraryHandle = koffi.load(env.ENGINE_LIB_PATH);
    this.runBacktest = toAsync<RunBacktestFn>(lib.func(
      'int run_backtest(const double *candles, int n, int strategy_id, ' +
        'const double *params, int n_params, ' +
        '_Out_ double *out_equity, _Out_ double *out_trades, int max_trades, ' +
        '_Out_ int *out_n_trades, _Out_ double *out_metrics, ' +
        'double initialCapital, double fee)',
    ));
    // char* out_error bound as uint8_t* (same ABI) so a Uint8Array receives the UTF-8 bytes.
    this.runBacktestRule = toAsync<RunBacktestRuleFn>(lib.func(
      'int run_backtest_rule(const double *candles, int n, const char *rule_json, ' +
        '_Out_ double *out_equity, _Out_ double *out_trades, int max_trades, ' +
        '_Out_ int *out_n_trades, _Out_ double *out_metrics, ' +
        'double initialCapital, double fee, ' +
        '_Out_ uint8_t *out_error, int error_cap)',
    ));
  }
}

/** koffi `fn.async(...args, callback)` → `(...args) => Promise<rc>`; the buffers are filled when it resolves. Exported for its unit test. */
export function toAsync<F extends (...args: never[]) => Promise<number>>(fn: ReturnType<LibraryHandle['func']>): F {
  const call = (...args: unknown[]): Promise<number> => new Promise((resolve, reject) => {
    fn.async(...args, (err: unknown, rc: number) => {
      if (err === null || err === undefined) resolve(rc);
      else reject(asError(err));
    });
  });
  return call as unknown as F;
}

/** A promise must reject with an Error (stack, instanceof): anything else is wrapped, the original kept as `cause`. */
function asError(reason: unknown): Error {
  return reason instanceof Error ? reason : new Error('koffi async call failed', { cause: reason });
}
