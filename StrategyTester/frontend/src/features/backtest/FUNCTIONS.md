# frontend/src/features/backtest — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## pages/BacktesterPage.tsx
- `BacktesterPage()` — form page; on submit runs the backtest and navigates to /results ✅
  - `handleRunBacktest(request)` — calls the API, passes the response through router state ✅
    - `runBacktest(request)` ✅ → api/client.ts
    - `describeBacktestError(e)` ✅ → utils/describe-backtest-error.ts · `<ErrorMessage title message>` ✅ → common/components
  - `<StrategyForm onRun>` ✅ → components/StrategyForm.tsx

## pages/RuleBacktestPage.tsx (Voie B, /backtest/rule)
- `RuleBacktestPage()` — text → rule preview → market fields → backtest → /results; editing the text drops the rule ✅
  - `handleTranslate()` — `parseStrategy(text)` ✅ → api/client.ts
  - `handleRun()` — validates the market (errors on the fields, nothing sent), then `runRuleBacktest({...request, ruleJson})` ✅ → api/client.ts, utils/market.ts
  - `describeBacktestError(e)` ✅ → utils/describe-backtest-error.ts · `<ErrorMessage title message>` ✅ → common/components
  - `<RulePreview>` · `<MarketFields>` ✅ → components/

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
- `describeBacktestError(error)` (utils/describe-backtest-error.ts, tested) — engine codes 1-5, then 422 (the AI produced no valid rule) and 504/408 (computation too long), else `describeHttpError` → common/api ✅
  - `ErrorDescription { title, detail? }` — French title + the precision line (the backend's `detail` when there is one)
  - `describeEngineCode(code, detail)` — 1 Valeur impossible · 2 Stratégie inconnue du moteur · 3 Erreur de calcul du moteur · 4 Erreur interne du moteur · 5 Règle invalide (detail = JSON path); other codes → undefined ✅
  - `describeStatus(error, detail)` — < 400 « Réponse inattendue du serveur » (non-JSON 2xx: proxy) · 400 · 413 · 422 (rephrase) · 429 (Retry-After via `retryHint`: s up to 90, then min rounded up) · 502 « Backend injoignable » · 503 · 504/408 · other 5xx/4xx ✅
  - `describeNonHttpError(error)` — a TypeError (fetch failed) → « Serveur injoignable »; any other value → « Erreur inattendue » + its message ✅
  - `shortRawBody(body)` — non-problem body as a detail: plain text only (starts with `<`, `{` or `[` → none), ≤ 200 chars then `…` ✅
