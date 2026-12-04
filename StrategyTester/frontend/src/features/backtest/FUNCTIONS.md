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
- `StrategyForm({ onRun })` — controlled form building a BacktestRequest ✅
  - `handleSetBeginTime / handleSetEndTime / handleSetStrategyId / handleSetInitialCapital / handleSetFeeBps / handleSetParams` — one setter per field ✅
  - `handleSubmissionOfParams()` — dates → Unix seconds, calls onRun ✅
- `MetricsPanel({ resultMetrics })` — the 7 metrics ✅
- `TradeTable({ trades })` — trades list ✅
- `RulePreview({ rule, attempts })` — readable LONG/SHORT lines + folded raw JSON ✅
  - `describeRule(rule)` ✅ → utils/describe-rule.ts
- `EquityChart` ⬜ — empty file (could reuse shared/ui/TimeSeriesChart)

## api/client.ts
- `runBacktest(request)` — POST /api/backtest via `postJson` → shared/api/http.ts (relative URL) ✅

## utils/ (pure, tested next to them: *.test.ts)
- `describeRule(rule)` / `describeNode(node)` — rule AST → readable text; unknown type → TYPE(params) ✅
  - `describeIndicator(node)` — TYPE(source, params…).output ✅
- `errorMessage(error)` — HttpError status + engineCode → user sentence; else "Network error" ✅
