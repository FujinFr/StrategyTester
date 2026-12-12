# frontend/src/features/backtest — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## pages/BacktesterPage.tsx
- `BacktesterPage()` — form page; on submit runs the backtest and navigates to /results ✅
  - `handleRunBacktest(request)` — calls the API, passes the response through router state ✅
    - `runBacktest(request)` ✅ → api/client.ts
    - `errorMessage(e)` ✅ → utils/error-message.ts

## pages/RuleBacktestPage.tsx (Voie B, /backtest/rule)
- `RuleBacktestPage()` — text → rule preview → market fields → backtest → /results; editing the text drops the rule ✅
  - `handleTranslate()` — `parseStrategy(text)` ✅ → api/client.ts
  - `handleRun()` — validates the market (errors on the fields, nothing sent), then `runRuleBacktest({...request, ruleJson})` ✅ → api/client.ts, utils/market.ts
  - `errorMessage(e)` ✅ → utils/error-message.ts
  - `<RulePreview>` · `<MarketFields>` ✅ → components/
  - `<StrategyForm onRun>` ✅ → components/StrategyForm.tsx

## pages/ResultsPage.tsx
- `ResultsPage()` — reads the response from router state, shows metrics + trades ✅
  - `<PageHeader>` · `<Card>` · `<Button>` · `<ErrorMessage>` · `<Loader>` ✅ → common/components
  - `<EquityChart>` · `<MetricsPanel>` · `<TradeTable>` ✅ → components/

## components/
- `StrategyForm({ onRun, loading })` — Voie A form (MUI): `<MarketFields>` + strategy id + params, per-field errors ✅
  - `handleSubmit(e)` — validates, then onRun(request) or shows the errors ✅
    - `toBacktestRequest(values)` ✅ → utils/backtest-form.ts
- `MarketFields({ value, onChange, errors, disabled })` — MUI: candle interval (select), dates, coin, capital, fees; shared by Voie A and Voie B ✅
- `RulePreview({ rule, attempts })` — Card: LONG/SHORT lines with Badges + folded raw JSON ✅
  - `describeRule(rule)` ✅ → utils/describe-rule.ts
- `MetricsPanel({ resultMetrics })` — the 7 metrics as StatTiles (formatPercent/formatNumber) ✅
- `TradeTable({ trades })` — columns (`COLUMNS`) on the shared `DataTable` (common/components), Badge for side/result, formatUtc ✅
- `EquityChart` ✅ — equity curve, via common/components (charts/TimeSeriesChart)
  - `toTimeSeries(equity)` — EquityPoint[] → TimeSeriesPoint[] ✅
  - `toTradeMarkers(trades)` — utils/trade-markers: entry arrow (L ▲ below / S ▼ above) + exit dot coloured by returnPct sign, sorted by time ✅

## api/client.ts (all through `postJson` → common/api/http.ts, relative URLs)
- `runBacktest(request)` — POST /api/backtest ✅
- `parseStrategy(text)` — POST /api/strategy/parse ✅
- `runRuleBacktest(request)` — POST /api/backtest/rule ✅

## utils/ (pure, tested next to them: *.test.ts)
- `toMarketRequest(fields)` — market strings → MarketRequest or per-field errors; empty ≠ 0 (market.ts) ✅
  - `parseNumber(raw)` — blank → NaN (not 0); exported for backtest-form ✅
  - `parseUtcDay(raw)` — "YYYY-MM-DD" → Unix seconds at 00:00 UTC; Feb 31 → NaN ✅
- `defaultMarketFields()` — BTC, 1d, 1970-01-01 → today (user's zone) (market.ts) ✅
- `toBacktestRequest({ market, strategyId, params })` — toMarketRequest + strategy id + params (backtest-form.ts) ✅
  - `parseParams(raw)` — "10, 30" → [10, 30]; null on any junk token ✅
- `describeRule(rule)` / `describeNode(node)` — rule AST → readable text; unknown type → TYPE(params) ✅
  - `describeIndicator(node)` — TYPE(source, params…).output ✅
- `errorMessage(error)` — HttpError status (400 by engineCode, 422, 429, 503) → user sentence; else "Network error" ✅
- `toMarketRequest(fields)` — form strings → MarketRequest (UTC Unix seconds) or per-field errors; empty ≠ 0 ✅
  - `parseNumber(raw)` — blank → NaN (not 0) ✅
  - `parseUtcDay(raw)` — "YYYY-MM-DD" → Unix seconds at 00:00 UTC; Feb 31 refused ✅
- `defaultMarketFields()` — BTC, 1970-01-01 → today ✅
