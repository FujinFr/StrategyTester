# frontend/src/common — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Shared by every feature: look here before writing a helper or a component in a feature.

## components/<type>/<Name>/ — design system, imported via the barrel `@/common/components`
Each: `<Name>.tsx` + `.stories.tsx` (+ `.css` using tokens.css). A new reusable component goes here, in its type.
- **buttons/** `Button({ children, variant, disabled, onClick, type })` — MUI Button (primary/ghost/danger) ✅
- **layout/** `PageHeader({ title, subtitle, overline, actions })` — title block of a page ✅
- **data-display/** `Card({ title, children })` — MUI Paper + overline title ✅
- **data-display/** `StatTile({ label, value, delta, hint })` — one metric, mono value, signed delta colour ✅
- **data-display/** `Badge({ children, tone })` — tone = meaning (up/down/warn/mock/neutral/accent) ✅
- **data-display/** `DataTable({ rows, columns, rowKey, ariaLabel, onRowClick?, empty? })` — MUI Table on typed columns `DataTableColumn<T> { id, header, align?, mono?, cell(row) }`; stable `rowKey`; empty state replaces the table; clickable row = tab stop, mouse / Enter (no key repeat) / Space, hover only when clickable; a control inside a cell and content portalled out of the row (menu, dialog) never activate the row ✅. No sorting yet: it would be optional fields on the column + TanStack Table (kept as a dependency) driving the rows. Used by `TradesTable`; `TokenTable` (memecoin) migrates in a PR after #101 is merged.
  - `clickableProps(activate)` → `fromInnerControl(event)` (local)
- **charts/** `TimeSeriesChart({ points, markers?, height })` — lightweight-charts line + optional markers (tone → token), created/removed in useEffect, themed from tokens; shows hours on the time axis when the points are < 1 day apart (`isIntradaySeries`) ✅
- **feedback/** `ErrorMessage({ message })` — page error banner (MUI Alert, role=alert, keeps \n); nothing if empty ✅
- **feedback/** `Loader({ active, label })` — page progress bar (MUI LinearProgress); nothing if inactive ✅
- **forms/** — generic inputs (none yet; feature forms stay in their feature)

## api/http.ts
- `getJson(path)` — GET relative URL, throws HttpError on !ok ✅
- `postJson(path, body)` — POST JSON, throws HttpError on !ok ✅
  - `readResponse(response)` — !ok → HttpError, else JSON ✅
- `HttpError(status, body)` — status + raw body + problem+json `detail` / `engineCode` ✅
  - `parseProblem(body)` — typed fields of a problem+json body, {} otherwise ✅

## utils/format.ts — Intl fr-FR, dates in UTC (tested: format.test.ts)
- `formatNumber(value, digits)` ✅ · `formatPercent(value, digits)` ✅ — non-finite → "—"
- `formatUtc(ms)` ✅ — dd/MM/yyyy HH:mm UTC
- `formatSol(lamports)` ⬜

## utils/time-scale.ts — chart time-axis helpers (tested: time-scale.test.ts)
- `isIntradaySeries(points)` ✅ — true when two consecutive points are < 86 400 s apart → the chart shows hours; used by `TimeSeriesChart`

## styles/
- `tokens.css` — the design tokens (no function) ✅ · `Tokens.mdx` — Storybook page ✅
- `muiTheme` (styles/mui-theme.ts) — MUI dark theme mirroring tokens.css ✅
