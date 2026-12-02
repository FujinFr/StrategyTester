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
  - `<StrategyForm onRun>` ✅ → components/StrategyForm.tsx

## pages/ResultsPage.tsx
- `ResultsPage()` — reads the response from router state, shows metrics + trades ✅
  - `<MetricsPanel>` · `<TradeTable>` ✅ → components/

## components/
- `StrategyForm({ onRun })` — MUI form (one TextField per field), shows per-field errors ✅
  - `handleChange(name, value)` — updates one field, clears its error ✅
  - `handleSubmit(e)` — validates, then onRun(request) or shows the errors ✅
    - `toBacktestRequest(values)` ✅ → utils/backtest-form.ts
- `MetricsPanel({ resultMetrics })` — the 7 metrics ✅
- `TradeTable({ trades })` — trades list ✅
- `EquityChart` ⬜ — empty file (could reuse shared/ui/TimeSeriesChart)

## api/client.ts
- `runBacktest(request)` — POST /api/backtest via `postJson` → shared/api/http.ts (relative URL) ✅

## utils/ (pure, tested next to them: *.test.ts)
- `toBacktestRequest(values)` — form strings → BacktestRequest or per-field errors; empty ≠ 0 ✅
  - `parseNumber(raw)` — blank → NaN (not 0) ✅
  - `parseParams(raw)` — "10, 30" → [10, 30]; null on any junk token ✅
  - `parseUtcDay(raw)` — "YYYY-MM-DD" → Unix seconds at 00:00 UTC ✅
- `errorMessage(error)` — HttpError status + engineCode → user sentence; else "Network error" ✅
