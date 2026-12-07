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
- `MarketDataRepository.findCandles(window)` — closed candles of `window.coin` at `window.interval`, ascending, de-duplicated; IntegrationRequestError → MarketDataUnavailableError (503); unknown coin / empty / truncated window → MarketDataRequestError (400) ✅
  - (private) `assertKnownCoin(coin)` — coin list cached COIN_LIST_TTL_MS (1 h), failure not cached ✅
    - `meta(env.HYPERLIQUID_INFO_URL)` ✅ → integrations/hyperliquid/POST/info/meta.ts
  - (private) `fetchAllPages(window)` — follows the cursor (page size not assumed), stops on the interval length (CANDLE_INTERVAL_MS), max 50 pages ✅
    - `candleSnapshot(env.HYPERLIQUID_INFO_URL, req)` ✅ → integrations/hyperliquid/POST/info/candle-snapshot.ts
  - (private) `toWindowCandles(raw, window)` — drops open candles + out-of-window, dedupes, sorts ✅
    - `toCandle(c)` ✅ → utils/candles.utils.ts
  - `windowCoverageProblem(candles, window)` ✅ → utils/candles.utils.ts

## utils/candles.utils.ts (pure)
- `toFlatCandles(candles)` — ICandle[] → Float64Array [time, o, h, l, c, v] × n ✅
- `toCandle(c)` — Hyperliquid candle (ms, strings) → ICandle (s, numbers) ✅
- `windowCoverageProblem(candles, window)` — message when empty or truncated (first candle ≥ begin + 1 interval), else null ✅
  - (private) `isoDate(seconds)` — Unix s → YYYY-MM-DD UTC ✅

## errors/ · dto/ · interfaces/
- `MarketDataUnavailableError` (503) · `MarketDataRequestError` (400) · `QueryCandlesDto`, `CandleDto`, `IsCoin()` (→ common/validators/is-coin.validator.ts) · `ICandle`, `ICandleWindow` (+ interval), `CANDLE_INTERVALS`, `CANDLE_INTERVAL_MS` — no functions
