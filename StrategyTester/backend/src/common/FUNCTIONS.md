# backend/src/common — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## filters/api-exception.filter.ts
- `ApiExceptionFilter.catch(exception, host)` — turns any error into RFC 9457 problem details + engineCode ✅
  - `classify(exception)` — status/detail/engineCode: engine 1, 5 → 400 (`isCallerFault`), 2-4 → 500, layout/validation → 400 (-1), no data → 503 ✅
    - `httpDetail(exception)` — joins ValidationPipe messages into one string ✅
    - `isBodyParserError(exception)` — Express body-parser http-errors (413 too large, 400 bad JSON) keep their 4xx, engineCode -1 ✅

## validators/is-greater-than.validator.ts
- `IsGreaterThan(other)` — class-validator property decorator: value > sibling property `other` (endTime > beginTime) ✅

## validators/is-coin.validator.ts
- `IsCoin()` — property decorator (doc + string + COIN_PATTERN) for a Hyperliquid perp name; shared by market-data and backtest DTOs ✅

## validators/is-candle-interval.validator.ts
- `IsCandleInterval()` — optional, one of CANDLE_INTERVALS (15m, 1h, 4h, 1d); the DTO property defaults to 1d ✅

## interfaces/problem-details.interface.ts
- `IProblemDetails`, `NOT_FROM_ENGINE` (= -1) — types/constants only
