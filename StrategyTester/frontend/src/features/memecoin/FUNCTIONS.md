# frontend/src/features/memecoin — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## routes.tsx
- `memecoinRoutes` — the 5 pages under /memecoin ✅ (data, no function)

## pages/
- `TokensPage()` — tokens table, status filter kept in the URL (`?status=`), "Charger plus" by cursor ✅; opening a token passes `{ status }` as router state (`DetailLocationState`), the mint is `encodeURIComponent`-ed
  - `useSearchParams()` + `useLocation()` + `parseStatus` → utils/tokens.ts · `useTokens(status)` → hooks/ · `mergeTokenPages` → utils/tokens.ts
  - `<TokenStatusFilter>` `<TokenTable onSelect>` `<LoadMoreButton>` → components/ · `<PageHeader>` `<Loader>` `<HttpErrorMessage>` → common/components
  - `<HttpErrorMessage error>` (common/components) → `describeHttpError` (common/api) for every failed query
- `TokenDetailPage()` — identity, latest snapshot, history chart; unknown mint (404/400) = "Token introuvable" state ✅
  - `useToken(mint)` · `useTokenHistory(mint)` → hooks/ · `isTokenNotFound` · `toSolReservesSeries` · `listPath(location.state)` ("← Tous les tokens" keeps the list's `?status=`) → utils/tokens.ts
  - `<TokenInfo>` `<CurveSnapshotPanel>` → components/ · `<Card>` `<TimeSeriesChart>` → common/components
  - `ReservesHistory({ mint })` — chart + `<LoadMoreButton>` "Charger plus d'historique" (pages of 200, **newest first**: the next page goes back in time; the chart re-sorts chronologically) ✅ (local component)
  - `TokenNotFound({ mint, onBack })` ✅ (local component)
- `MyBuysPage()` — watched-wallet buys, verdicts, verify-before-buy form
  - `<VerifyTweetForm>` → components/ · `<DataTable>` → common/components
- `PortfolioPage()` — paper capital, PnL, positions
  - `fetchPortfolio()` → api/
- `PerformancePage()` — metrics vs random baseline
  - `fetchPerformance()` → api/

## hooks/useTokens.ts ✅ — TanStack Query; lists are `useInfiniteQuery` (cursor = previous page's `nextCursor`)
- `useTokens(status?)` — over fetchTokens; the status is in the query key, so a filter change restarts at page 1; `staleTime` 30 s, no refetch on focus
- `useToken(mint)` — over fetchToken
- `useTokenHistory(mint)` — over fetchTokenHistory with `order: 'desc'` (first page = now); `'desc'` is in the query key

## api/memecoin.api.ts — calls /api/memecoin/* (relative URLs, via `getJson`)
- `PageRequest` ✅ — `{ cursor? }`, the request shape of a page
- `fetchTokens({ status?, cursor? })` ✅ · `fetchToken(mint)` ✅ · `fetchTokenHistory(mint, { cursor?, order? })` ✅ (limit 200; no `order` = API default asc)
  - `queryString(values)` — "?a=1&b=2" from the defined values ✅
  - `getJson` → common/api/http.ts
- `verifyTweet(url, mint?)` ⬜ · `fetchPortfolio()` ⬜ · `fetchPerformance()` ⬜

## types.ts — hand-written mirrors of memecoin/api response DTOs (u64 amounts stay `string`)
- `TOKEN_STATUSES` / `TokenStatus` · `TokenDto` · `CurveSnapshotDto` · `TokenDetailDto` · `TokenPageDto` · `SnapshotPageDto` ✅ · `Score` · `TweetVerdict` (spec types, not served yet)

## utils/tokens.ts ✅ (tested: tokens.test.ts)
- `STATUS_LABELS` — status → French label (badge + filter)
- `parseStatus(param)` — `?status=` → TokenStatus, unknown → undefined (no filter)
- `mergeTokenPages(pages)` — pages → one list, a mint kept once
- `shortAddress(address)` — "So11…1112"
- `lamportsToSolNumber(lamports)` — exact decimal text → number, **for the chart only**
- `toSolReservesSeries(snapshots)` — real SOL over time: whole seconds, strictly increasing, one point per second (the most recent snapshot of a second wins, whatever the input order)
- `isTokenNotFound(error)` — HttpError 404 / 400
- `listPath(state)` — router state `{ status }` (re-validated with `parseStatus`) → `/memecoin?status=…`; anything else (direct visit, unknown status) → `/memecoin`

## components/ (⬜ unless stated)
- `TokenStatusFilter({ value, onChange })` — native select, "Tous" + the 4 statuses ✅
- `LoadMoreButton({ label, loading, hasMore, endMessage, onClick })` — "Charger plus" of a cursor list: `busy` (aria-disabled, focus kept, clicks ignored) + `aria-busy` while loading; phases idle → requested → loading → idle | ended (`nextPhase`), so a refetch never repeats the end; stays mounted on the last page to announce `endMessage` in a polite live region and take the focus the button leaves (only after a click, only if the focus was lost); key it by the list identity ✅ (used by TokensPage and ReservesHistory)
- `TokenInfo({ token })` — name, status, full mint + creator, creation instant (UTC) ✅
- `CurveSnapshotPanel({ snapshot })` — 4 reserves via `formatSol` / `formatTokens` (exact), complete badge, null → message ✅
- `TokenStatusBadge({ status })` — status → Badge tone (quarantine = warn) → uses common/components Badge ✅
- `TweetVerdictBadge({ verdict })` — verdict → Badge tone
- `DataFreshnessBadge({ stale, mock })` — badge only when stale or mock
- `CurveProgress({ progress })` — bonding-curve fill bar
- `ScoreBreakdown({ score })` — total + 4 sub-scores, reasons, risks → uses StatTile
- `TokenTable({ tokens, onSelect })` — MUI Table like backtest's TradesTable (the shared `DataTable` is still a stub), empty message inside ✅
- `VerifyTweetForm({ onSubmit })` — react-hook-form + zodResolver
  - `VerifyTweetSchema` ✅ → components/verifyTweet.schema.ts
