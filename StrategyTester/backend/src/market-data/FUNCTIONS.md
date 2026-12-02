# backend/src/market-data — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## controllers/market-data.controller.ts
- `GET /api/market-data/candles` · `MarketDataController.findCandles(query)` — candles of [begin, end] ✅
  - `MarketDataService.findCandles(window)` ✅

## services/market-data.service.ts
- `MarketDataService.findCandles(window)` — domain candles of the window ✅
  - `MarketDataRepository.findCandles(window)` ✅ → repositories/
- `MarketDataService.findFlatCandles(window)` — same, in the flat C ABI layout (used by backtest/) ✅
  - `MarketDataRepository.findCandles(window)` ✅ → repositories/
  - `toFlatCandles(candles)` ✅ → utils/candles.utils.ts

## repositories/market-data.repository.ts
- `MarketDataRepository.findCandles(window)` — closed candles of `window.coin` at `window.interval`, ascending, de-duplicated; IntegrationRequestError → MarketDataUnavailableError (503) ✅
  - (private) `fetchAllPages(window)` — follows the cursor (page size not assumed), stops on the interval length (CANDLE_INTERVAL_MS), max 50 pages ✅
    - `candleSnapshot(env.HYPERLIQUID_INFO_URL, req)` ✅ → integrations/hyperliquid/POST/info/candle-snapshot.ts
  - (private) `toWindowCandles(raw, window)` — drops open candles + out-of-window, dedupes, sorts ✅
    - `toCandle(c)` ✅ → utils/candles.utils.ts

## utils/candles.utils.ts (pure)
- `toFlatCandles(candles)` — ICandle[] → Float64Array [time, o, h, l, c, v] × n ✅
- `toCandle(c)` — Hyperliquid candle (ms, strings) → ICandle (s, numbers) ✅

## errors/ · dto/ · interfaces/
- `MarketDataUnavailableError` · `QueryCandlesDto`, `CandleDto`, `IsCoin()` (→ common/validators/is-coin.validator.ts) · `ICandle`, `ICandleWindow` (+ interval), `CANDLE_INTERVALS`, `CANDLE_INTERVAL_MS` — no functions
