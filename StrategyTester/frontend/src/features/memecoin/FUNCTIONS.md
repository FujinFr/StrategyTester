# frontend/src/features/memecoin — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## routes.tsx
- `memecoinRoutes` — the 5 pages under /memecoin ✅ (data, no function)

## pages/ (all ⬜)
- `TokensPage()` — detected tokens, filters, score, freshness
  - `useTokens(status)` → hooks/useTokens.ts · `<TokenTable>` → components/
- `TokenDetailPage()` — chart, holders, score explanation, tweet checks
  - `useToken(mint)` → hooks/ · `<ScoreBreakdown>` `<TweetVerdictBadge>` `<DataFreshnessBadge>` → components/ · `<TimeSeriesChart>` → common/components
- `MyBuysPage()` — watched-wallet buys, verdicts, verify-before-buy form
  - `<VerifyTweetForm>` → components/ · `<DataTable>` → common/components
- `PortfolioPage()` — paper capital, PnL, positions
  - `fetchPortfolio()` → api/
- `PerformancePage()` — metrics vs random baseline
  - `fetchPerformance()` → api/

## hooks/useTokens.ts (⬜)
- `useTokens(status?)` — TanStack Query over fetchTokens
- `useToken(mint)` — TanStack Query over fetchToken

## api/memecoin.api.ts (⬜) — calls /api/memecoin/*
- `fetchTokens(status?)` · `fetchToken(mint)` · `verifyTweet(url, mint?)` · `fetchPortfolio()` · `fetchPerformance()`
  - `getJson` / `postJson` → common/api/http.ts

## components/ (⬜ unless stated)
- `TokenStatusBadge({ status })` — status → Badge tone (quarantine = warn) → uses common/components Badge
- `TweetVerdictBadge({ verdict })` — verdict → Badge tone
- `DataFreshnessBadge({ stale, mock })` — badge only when stale or mock
- `CurveProgress({ progress })` — bonding-curve fill bar
- `ScoreBreakdown({ score })` — total + 4 sub-scores, reasons, risks → uses StatTile
- `TokenTable({ tokens, onSelect })` — memoised columns over common/components DataTable
- `VerifyTweetForm({ onSubmit })` — react-hook-form + zodResolver
  - `VerifyTweetSchema` ✅ → components/verifyTweet.schema.ts
