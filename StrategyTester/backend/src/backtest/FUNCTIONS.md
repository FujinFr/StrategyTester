# backend/src/backtest — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## backtest.controller.ts
- `POST /api/backtest` · `BacktestController.run(body)` — maps the DTO to IBacktestRequest, delegates ✅
  - `BacktestService.run(request)` ✅

## backtest.service.ts
- `BacktestService.run(request)` — candles of the window → engine → result ✅
  - `MarketDataService.findFlatCandles(window)` ✅ → market-data/market-data.service.ts
  - `EngineService.run(candles, request)` ✅ → engine/engine.service.ts

## dto/ · interfaces/
- `CreateBacktestDto`, `BacktestResponseDto` (+ Metrics/EquityPoint/Trade DTOs) · `IBacktestRequest` — no functions
