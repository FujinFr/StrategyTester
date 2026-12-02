# backend/src/backtest — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## controllers/backtest.controller.ts
- `POST /api/backtest` · `BacktestController.run(body)` — maps the DTO to IBacktestRequest, delegates ✅
  - `BacktestService.run(request)` ✅
- `POST /api/backtest/rule` · `BacktestController.runRule(body)` — Voie B (ADR-008): maps the DTO to IRuleBacktestRequest ✅
  - `BacktestService.runRule(request)` ✅

## services/backtest.service.ts
- `BacktestService.run(request)` — candles of the window → engine → result ✅
  - `MarketDataService.findFlatCandles(window)` ✅ → market-data/services/market-data.service.ts
  - `EngineService.run(candles, request)` ✅ → engine/services/engine.service.ts
- `BacktestService.runRule(request)` — same candle path, rule JSON passed to the engine untouched ✅
  - `MarketDataService.findFlatCandles(window)` ✅ → market-data/services/market-data.service.ts
  - `EngineService.runRule(candles, request)` ✅ → engine/services/engine.service.ts

## dto/ · interfaces/
- `BacktestMarketDto` (abstract: capital, fees, window + interval (default 1d) — shared) · `CreateBacktestDto`, `CreateRuleBacktestDto` (ruleJson ≤ `MAX_RULE_BYTES`, no NUL), `BacktestResponseDto` (+ Metrics/EquityPoint/Trade DTOs) · `IBacktestRequest`, `IRuleBacktestRequest` — no functions
