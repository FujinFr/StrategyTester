# frontend/src/shared — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Shared by every feature: look here before writing a helper or a component in a feature.

## ui/ — design system (each has a .stories.tsx and a .css using tokens.css)
- `Button({ children, variant, disabled, onClick })` ⬜
- `Badge({ children, tone })` — tone = meaning (up/down/warn/mock/neutral/accent) ⬜
- `Card({ title, children })` ⬜
- `StatTile({ label, value, delta, hint })` — one metric, mono value, signed delta colour ⬜
- `PageHeader({ title, subtitle, actions })` ⬜
- `DataTable({ rows, columns, empty })` — TanStack Table v9 `useTable`, sortable ⬜
- `TimeSeriesChart({ points, height })` — lightweight-charts line, created/removed in useEffect, themed from tokens ✅

## api/http.ts
- `getJson(path)` — GET relative URL, throws HttpError on !ok ✅
- `postJson(path, body)` — POST JSON, throws HttpError on !ok ✅
  - `readResponse(response)` — !ok → HttpError, else JSON ✅
- `HttpError(status, body)` — status + raw body + problem+json `detail` / `engineCode` ✅
  - `parseProblem(body)` — typed fields of a problem+json body, {} otherwise ✅

## utils/format.ts (⬜) — Intl, dates in UTC
- `formatPercent(value, digits)` · `formatSol(lamports)` · `formatUtc(ms)`

## styles/
- `tokens.css` — the design tokens (no function) ✅ · `Tokens.mdx` — Storybook page ✅
- `muiTheme` (styles/mui-theme.ts) — MUI dark theme mirroring tokens.css ✅
