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
  - `handleRun()` — `runRuleBacktest({...toMarketRequest(market), ruleJson})` ✅ → api/client.ts, utils/market.ts
  - `errorMessage(e)` ✅ → utils/error-message.ts
  - `<RulePreview>` · `<MarketFields>` ✅ → components/
  - `<StrategyForm onRun>` ✅ → components/StrategyForm.tsx

## pages/ResultsPage.tsx
- `ResultsPage()` — reads the response from router state, shows metrics + trades ✅
  - `<MetricsPanel>` · `<TradeTable>` ✅ → components/

## components/
- `StrategyForm({ onRun, loading })` — Voie A MUI form: `<MarketFields>` + strategy id + params, per-field errors ✅
  - `handleSubmit(e)` — validates, then onRun(request) or shows the errors ✅
    - `toBacktestRequest({ market, strategyId, params })` ✅ → utils/backtest-form.ts
- `MarketFields({ value, onChange, errors, disabled })` — coin, dates, capital, fees (MUI); shared by Voie A and Voie B ✅
- `RulePreview({ rule, attempts })` — readable LONG/SHORT lines + folded raw JSON ✅
  - `describeRule(rule)` ✅ → utils/describe-rule.ts
- `MetricsPanel({ resultMetrics })` — the 7 metrics ✅
- `TradeTable({ trades })` — trades list ✅
- `EquityChart` ✅ — equity curve, via shared/ui/TimeSeriesChart
  - `toTimeSeries(equity)` — EquityPoint[] → TimeSeriesPoint[] ✅

## api/client.ts (all through `postJson` → shared/api/http.ts, relative URLs)
- `runBacktest(request)` — POST /api/backtest ✅
- `parseStrategy(text)` — POST /api/strategy/parse ✅
- `runRuleBacktest(request)` — POST /api/backtest/rule ✅

## utils/ (pure, tested next to them: *.test.ts)
- `toBacktestRequest(values)` — market fields + strategy id + params → BacktestRequest or per-field errors ✅
  - `toMarketRequest(market)` ✅ → utils/market.ts
  - `parseParams(raw)` — "10, 30" → [10, 30]; null on any junk token ✅
- `describeRule(rule)` / `describeNode(node)` — rule AST → readable text; unknown type → TYPE(params) ✅
  - `describeIndicator(node)` — TYPE(source, params…).output ✅
- `errorMessage(error)` — HttpError status + engineCode → user sentence; else "Network error" ✅
- `toMarketRequest(fields)` — form strings → MarketRequest (UTC Unix seconds) or per-field errors; empty ≠ 0 ✅
  - `parseNumber(raw)` — blank → NaN (not 0) ✅
  - `parseUtcDay(raw)` — "YYYY-MM-DD" → Unix seconds at 00:00 UTC; Feb 31 refused ✅
- `defaultMarketFields()` — BTC, 1970-01-01 → today ✅
