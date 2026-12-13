# backend/src/engine — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

No controller: reached only through backtest/.

## services/engine.service.ts
- `EngineService.run(candles, run)` — Voie A (v1): one native backtest off the event loop, returns Promise<IBacktestResult> ✅
  - `candleCount(candles)` — length % 6 ≠ 0 or n > MAX_CANDLES (500 000) → InvalidCandleLayoutError (400) ✅
  - `allocateOutputs(n)` — the 4 output buffers (max_trades = n: no silent truncation, NUM-07) ✅
  - `callNative(symbol, call)` — awaits the single koffi async call; wraps a crash in EngineInternalError ✅
    - `NativeEngineProvider.runBacktest(...)` ✅ → providers/native-engine.provider.ts
  - `EngineError.forCode(rc)` — non-zero code → typed error ✅ → errors/engine.errors.ts
  - `readResult(candles, out)` — buffers → IBacktestResult ✅
    - `readMetrics(out)` / `readEquity(candles, out)` / `readTrades(out, count)` ✅ → utils/engine-output.utils.ts
- `EngineService.runRule(candles, rule)` — Voie B (v2): rule JSON string → IBacktestResult ✅
  - `candleCount` · `allocateOutputs` · `callNative` · `readResult` (shared with run) ✅
    - `NativeEngineProvider.runBacktestRule(...)` ✅ → providers/native-engine.provider.ts
  - `decodeCString(bytes)` — out_error UTF-8 up to the NUL ✅ → utils/engine-output.utils.ts
  - `EngineError.forCode(rc, message)` — rc 5 → InvalidRuleError carrying out_error ✅

## providers/native-engine.provider.ts
- `new NativeEngineProvider(env)` — koffi.load(ENGINE_LIB_PATH) once, binds `run_backtest` (12 params) and `run_backtest_rule` (12 params) as async (worker thread) ✅
  - `toAsync(fn)` — koffi `fn.async(..., cb)` → `(...args) => Promise<rc>`; a non-Error rejection is wrapped by `asError` (original kept as `cause`); exported for `test/engine/to-async.spec.ts` ✅

## utils/engine-output.utils.ts — flat buffers → domain objects (pure)
- `readMetrics(m)` — out_metrics[0..6] → IMetrics ✅
- `readEquity(candles, equity)` — one {time, equity} per candle ✅
- `decodeCString(bytes)` — NUL-terminated UTF-8 buffer → string ✅
- `readTrades(t, count)` — first `count` trades of out_trades ✅
  - `toSide(code)` — 1 → LONG, 2 → SHORT, else FLAT ✅

## errors/engine.errors.ts
- `EngineError.forCode(code, engineMessage?)` — rc 1 and 5 carry out_error when given · 1 InvalidUserValue · 2 UnknownStrategy · 3 EngineComputation · 4/other EngineInternal · 5 InvalidRule (message = out_error, → 400) ✅
- `InvalidCandleLayoutError` — candle buffer not a multiple of 6 (→ 400, -1) ✅

## interfaces/engine.interface.ts
- `EngineCode`, strides, `ESide`, `IBacktestResult`, `IEngineRunParams`, `IEngineRuleParams`, `ERROR_CAP`, `RunBacktestFn`, `RunBacktestRuleFn` — types/constants only
