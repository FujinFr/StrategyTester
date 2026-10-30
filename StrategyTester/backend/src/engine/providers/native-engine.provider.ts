// ≈ NativeEngine.java — the infrastructure edge: loads libstrategytester ONCE and binds
// run_backtest with the exact signature of engine/include/engine_api.h.
//
//   Java FFM                         koffi
//   SymbolLookup.libraryLookup  →    koffi.load(path)
//   FunctionDescriptor.of(...)  →    lib.func('int run_backtest(...)')
//   Arena + MemorySegment       →    typed arrays passed directly; `_Out_` buffers are
//                                    written back into them after the call.
// Doc: https://koffi.dev/functions · https://koffi.dev/pointers
import { Inject, Injectable } from '@nestjs/common';
import koffi, { LibraryHandle } from 'koffi';
import { ENV } from '../../config/config.constants';
import type { Env } from '../../config/env';
import type { RunBacktestFn } from '../interfaces/engine.interface';

@Injectable()
export class NativeEngineProvider {
  readonly runBacktest: RunBacktestFn;

  constructor(@Inject(ENV) env: Env) {
    const lib: LibraryHandle = koffi.load(env.ENGINE_LIB_PATH);
    this.runBacktest = lib.func(
      'int run_backtest(const double *candles, int n, int strategy_id, ' +
        'const double *params, int n_params, ' +
        '_Out_ double *out_equity, _Out_ double *out_trades, int max_trades, ' +
        '_Out_ int *out_n_trades, _Out_ double *out_metrics, ' +
        'double initialCapital, double fee)',
    ) as RunBacktestFn;
  }
}
