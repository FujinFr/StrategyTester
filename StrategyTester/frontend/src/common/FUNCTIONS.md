# frontend/src/common — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Shared by every feature: look here before writing a helper or a component in a feature.

## components/<type>/<Name>/ — design system, imported via the barrel `@/common/components`
Each: `<Name>.tsx` + `.stories.tsx` (+ `.css` using tokens.css). A new reusable component goes here, in its type.
- **buttons/** `Button({ children, variant, disabled, busy, onClick, type })` — MUI Button (primary/ghost/danger); `busy` = aria-disabled (dimmed by the theme), focusable, clicks ignored, a busy submit does not submit ✅
- **layout/** `PageHeader({ title, subtitle, overline, actions })` — title block of a page ✅
- **data-display/** `Card({ title, children })` — MUI Paper + overline title ✅
- **data-display/** `StatTile({ label, value, delta, hint })` — one metric, mono value, signed delta colour ✅
- **data-display/** `Badge({ children, tone })` — tone = meaning (up/down/warn/mock/neutral/accent) ✅
- **data-display/** `DataTable({ rows, columns, rowKey, ariaLabel, empty? })` — MUI Table on typed columns `DataTableColumn<T> { id, header, align?, mono?, cell(row) }`; stable `rowKey`; empty state replaces the table; hover on every row; rows are not clickable (to navigate: a link or a button in a cell) ✅. No sorting yet: it would be optional fields on the column + TanStack Table (kept as a dependency) driving the rows. Used by `TradeTable` (backtest), `TradeTable` / `PositionTable` / `TokenTable` (memecoin).
  - `clickableProps(activate)` → `fromInnerControl(event)` (local)
- **charts/** `TimeSeriesChart({ points, markers?, height })` — lightweight-charts line + optional markers (tone → token), created/removed in useEffect, themed from tokens; shows hours on the time axis when the points are < 1 day apart (`isIntradaySeries`) ✅
- **feedback/** `ErrorMessage({ title?, message? })` — page error banner (MUI Alert + AlertTitle, role=alert, keeps \n); nothing without a title or a message ✅
- **feedback/** `HttpErrorMessage({ error })` — `ErrorMessage` fed by `describeHttpError` (French title + detail of a failed API call) ✅
- **feedback/** `Loader({ active, label })` — page progress bar (MUI LinearProgress); nothing if inactive ✅
- **forms/** — generic inputs (none yet; feature forms stay in their feature)

## api/http.ts
- `getJson(path)` — GET relative URL, throws HttpError on !ok ✅
- `postJson(path, body)` — POST JSON, throws HttpError on !ok ✅
  - `readResponse(response)` — !ok → HttpError (with Retry-After), else JSON ✅
- `HttpError(status, body, retryAfterSeconds?)` — status + raw body + problem+json `detail` / `engineCode` + numeric Retry-After (429) ✅
  - `parseRetryAfter(header)` — "17" / " 30 " → seconds, kept only in ]0, 24 h] (`/^\d{1,6}$/`); a date, 0, a decimal, a huge value or nothing → undefined ✅
  - `parseProblem(body)` — typed fields of a problem+json body, {} otherwise ✅

## api/query-string.ts (tested)
- `queryString(values)` ✅ — "?a=1&b=2" from the defined values only, each encoded; "" when there are none (moved from memecoin.api)

## api/describe-http-error.ts (moved from features/backtest, tested)
- `describeHttpError(error)` — any thrown value → `{ title, detail? }` in French, by HTTP status, generic texts only (a feature's own texts wrap it: `describeBacktestError`) ✅
- `httpErrorDetail(error)` — problem+json `detail`, else a short plain-text body ✅

## utils/format.ts — Intl fr-FR; an instant in the reader's zone, a fixed day in UTC (tested: format.test.ts; vitest runs in Europe/Paris, test/setup.ts)
- `formatNumber(value, digits)` ✅ · `formatPercent(value, digits)` ✅ — non-finite → "—"
- `formatInstant(iso, timeZone?)` ✅ — an API instant (ISO 8601) → "dd/MM/yyyy HH:mm" in the browser's zone (or an IANA `timeZone`); for moments whose hour matters; unreadable → "—"
  - `formatInZone` · `zoneFormatter` — built from `formatToParts` (same output on every engine, midnight = 00), one cached `Intl.DateTimeFormat` per zone
- `SOL_DECIMALS` ✅ — 9, the only place lamports' base is written (also used by `lamportsToSolNumber`)
- `formatInstantSeconds(iso, timeZone?)` ✅ — same, to the second (a simulated latency must be visible)
- `formatUtc(ms, pattern?)` ✅ — dd/MM/yyyy HH:mm in UTC (or `pattern`), for a fixed day (backtest candles); non-finite → "—"
- `formatSol(lamports, digits=4)` ✅ — u64 decimal string → "0,0213 SOL", exact via BigInt; non-zero below precision → "< 0,0001"; not a u64 (non-digits, > 20 digits, > 2^64-1) → "—"; `digits` clamped to 0..decimals, NaN → 0
- `formatTokens(units, digits=2)` ✅ — same for token units (6 decimals)
  - `formatFixedPoint(raw, decimals, digits)` — the BigInt rounding half up, fr-FR grouping

## utils/time-scale.ts — chart time-axis helpers (tested: time-scale.test.ts)
- `isIntradaySeries(points)` ✅ — true when two consecutive points are < 86 400 s apart → the chart shows hours; used by `TimeSeriesChart`

## styles/
- `tokens.css` — the design tokens (no function) ✅ · `Tokens.mdx` — Storybook page ✅
- `muiTheme` (styles/mui-theme.ts) — MUI dark theme mirroring tokens.css ✅
