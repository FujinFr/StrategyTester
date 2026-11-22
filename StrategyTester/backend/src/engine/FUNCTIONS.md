# backend/src/engine — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

No controller: reached only through backtest/.

## engine.service.ts
- `EngineService.run(candles, run)` — one native backtest, returns IBacktestResult; n > MAX_CANDLES (500 000) → InvalidCandleLayoutError (400) ✅
  - throws `InvalidCandleLayoutError` when length % 6 ≠ 0 ✅ → errors/engine.errors.ts
  - `allocateOutputs(n)` — the 4 output buffers (max_trades = n/2: known truncation, NUM-07) ✅
  - `EngineService.callNative(candles, n, run, out)` — the single koffi call; wraps a crash in EngineInternalError ✅
    - `NativeEngineProvider.runBacktest(...)` ✅ → providers/native-engine.provider.ts
  - `EngineError.forCode(rc)` — non-zero code → typed error ✅ → errors/engine.errors.ts
  - `readMetrics(out)` / `readEquity(candles, out)` / `readTrades(out, count)` ✅ → utils/engine-output.utils.ts

## providers/native-engine.provider.ts
- `new NativeEngineProvider(env)` — koffi.load(ENGINE_LIB_PATH) once, binds `run_backtest` (12 params) ✅

## utils/engine-output.utils.ts — flat buffers → domain objects (pure)
- `readMetrics(m)` — out_metrics[0..6] → IMetrics ✅
- `readEquity(candles, equity)` — one {time, equity} per candle ✅
- `readTrades(t, count)` — first `count` trades of out_trades ✅
  - `toSide(code)` — 1 → LONG, 2 → SHORT, else FLAT ✅

## errors/engine.errors.ts
- `EngineError.forCode(code)` — 1 InvalidUserValue · 2 UnknownStrategy · 3 EngineComputation · 4/other EngineInternal ✅
- `InvalidCandleLayoutError` — candle buffer not a multiple of 6 (→ 400, -1) ✅

## interfaces/engine.interface.ts
- `EngineCode`, strides, `ESide`, `IBacktestResult`, `IEngineRunParams`, `RunBacktestFn` — types/constants only
