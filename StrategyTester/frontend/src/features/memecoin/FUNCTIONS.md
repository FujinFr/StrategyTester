# frontend/src/features/memecoin — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## routes.tsx
- `memecoinRoutes` — the 6 pages under /memecoin (`positions/:id` added) ✅ (data, no function)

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
- `PortfolioPage()` — paper portfolio tiles, then the positions filtered by status (kept in the URL `?status=`), "Charger plus" by cursor; a row opens `/memecoin/positions/:id` ✅
  - `usePortfolio()` · `usePositions(status)` → hooks/usePaper.ts · `parsePositionStatus` · `mergePositionPages` → utils/paper.ts
  - `<PortfolioSummary>` `<StatusFilter>` `<PositionTable>` `<LoadMoreButton>` → components/ · `<Card>` `<PageHeader>` `<Loader>` `<HttpErrorMessage>` → common/components
- `PositionDetailPage()` — one paper position: title with the short mint, summary (mint links to its token page, PnL badge) + simulated executions; "back" → `portfolioPath(location.state)`; unknown id (404/400) = "Position introuvable" with the way back ✅
  - `usePosition(id)` → hooks/usePaper.ts · `isNotFound` → utils/pages.ts · `positionPnl` `formatSignedSol` → utils/paper.ts
  - `PositionSummary({ position })` ✅ (local component) → `<DefinitionList>` `<PositionStatusBadge>` · `<TradeTable>` → components/
- `PerformancePage()` — metrics vs random baseline
  - `fetchPerformance()` → api/

## hooks/useTokens.ts ✅ — TanStack Query; lists are `useInfiniteQuery` (cursor = previous page's `nextCursor`)
- `useTokens(status?)` — over fetchTokens; the status is in the query key, so a filter change restarts at page 1; `staleTime` 30 s, no refetch on focus
- `useToken(mint)` — over fetchToken
- `useTokenHistory(mint)` — over fetchTokenHistory with `order: 'desc'` (first page = now); `'desc'` is in the query key

## hooks/usePaper.ts ✅ — same patterns as useTokens.ts
- `usePortfolio()` — over fetchPortfolio, `staleTime` 30 s
- `usePositions(status?)` — `useInfiniteQuery` over fetchPositions, status in the key, no refetch on focus
- `usePosition(id)` — over fetchPosition

## api/memecoin.api.ts — calls /api/memecoin/* (relative URLs, via `getJson`)
- `PageRequest` ✅ — `{ cursor? }`, the request shape of a page
- `fetchTokens({ status?, cursor? })` ✅ · `fetchToken(mint)` ✅ · `fetchTokenHistory(mint, { cursor?, order? })` ✅ (limit 200; no `order` = API default asc)
  - `queryString(values)` — "?a=1&b=2" from the defined values ✅
  - `getJson` → common/api/http.ts
- `fetchPositions({ status?, cursor? })` ✅ · `fetchPosition(id)` ✅ (id encoded as a path segment) · `fetchPortfolio()` ✅
- `verifyTweet(url, mint?)` ⬜ · `fetchPerformance()` ⬜

## types.ts — hand-written mirrors of memecoin/api response DTOs (u64 amounts stay `string`)
- `TOKEN_STATUSES` / `TokenStatus` · `TokenDto` · `CurveSnapshotDto` · `TokenDetailDto` · `TokenPageDto` · `SnapshotPageDto` ✅
- paper: `POSITION_STATUSES` / `PositionStatus` · `ExitReason` · `TradeSide` · `PositionDto` · `TradeDto` · `PositionDetailDto` · `PositionPageDto` · `PortfolioDto` ✅ (PnL = signed decimal string) · `Score` · `TweetVerdict` (spec types, not served yet)

## utils/tokens.ts ✅ (tested: tokens.test.ts)
- `STATUS_LABELS` — status → French label (badge + filter)
- `parseStatus(param)` — `?status=` → TokenStatus, unknown → undefined (no filter)
- `mergeTokenPages(pages)` — pages → one list, a mint kept once → `mergePages` (utils/pages.ts)
- `shortAddress(address)` — "So11…1112"
- `lamportsToSolNumber(lamports)` — exact decimal text → number, **for the chart only**
- `toSolReservesSeries(snapshots)` — real SOL over time: whole seconds, strictly increasing, one point per second (the most recent snapshot of a second wins, whatever the input order)
- `isTokenNotFound(error)` — HttpError 404 / 400 → `isNotFound` (utils/pages.ts)
- `listPath(state)` — router state `{ status }` (re-validated with `parseStatus`) → `/memecoin?status=…`; anything else (direct visit, unknown status) → `/memecoin`

## utils/pages.ts ✅ — shared by every cursor list (tested: pages.test.ts)
- `mergePages(pages, keyOf)` — pages → one list, each key kept once (first occurrence)
- `isNotFound(error)` — HttpError 404 / 400

## utils/paper.ts ✅ (tested: paper.test.ts)
- `POSITION_STATUS_LABELS` · `EXIT_REASON_LABELS` — French labels
- `parsePositionStatus(param)` — `?status=` → PositionStatus, unknown → undefined
- `formatSignedSol(lamports)` — signed decimal string → "+0,0500 SOL" / "−0,0220 SOL" (exact, BigInt, via `formatSol`)
- `signOfLamports(lamports)` — -1 / 0 / 1 for a StatTile tone
- `positionPnl(position)` — exit − entry (BigInt, signed string), null without an exit
- `mergePositionPages(pages)` → `mergePages` by id
- `PositionLocationState` · `PORTFOLIO_PATH` · `portfolioPath(state)` — "back" keeps the status filter the user came from (mirror of `listPath`)

## components/ (⬜ unless stated)
- `StatusFilter({ value, statuses, labels, onChange })` — generic "Tous" + statuses native select ✅ (TokenStatusFilter and PortfolioPage)
- `DefinitionList({ rows })` — label / value grid, `address` rows wrap anywhere ✅ (TokenInfo, PositionDetailPage)
- `PositionStatusBadge({ status })` — open = accent, closed = neutral, unevaluable = warn ✅
- `PositionTable({ positions, onSelect })` — on the shared `DataTable`: mint (button named with date + mint), status, opened, stake, PnL badge, exit reason ✅
- `PnlBadge({ lamports })` — signed SOL in a Badge toned by its sign; null → "—" ✅
- `PortfolioSummary({ portfolio })` — StatTiles: capital, realised PnL (+ "PnL partiel" when closed positions were skipped), latent PnL / drawdown ("—" until a current price), counts ✅
- `TradeTable({ trades })` — on the shared `DataTable`: executions to the **second** (`formatIsoUtcSeconds`: the latency is visible) and their reasons ✅
- `TokenStatusFilter({ value, onChange })` — `StatusFilter` over the 4 token statuses ✅
- `LoadMoreButton({ label, loading, hasMore, endMessage, onClick })` — "Charger plus" of a cursor list: `busy` (aria-disabled, focus kept, clicks ignored) + `aria-busy` while loading; phases idle → requested → loading → idle | ended (`nextPhase`), so a refetch never repeats the end; stays mounted on the last page to announce `endMessage` in a polite live region and take the focus the button leaves (only after a click, only if the focus was lost); key it by the list identity ✅ (used by TokensPage and ReservesHistory)
- `TokenInfo({ token })` — name, status, full mint + creator, creation instant (UTC), via `DefinitionList` ✅
- `CurveSnapshotPanel({ snapshot })` — 4 reserves via `formatSol` / `formatTokens` (exact), complete badge, null → message ✅
- `TokenStatusBadge({ status })` — status → Badge tone (quarantine = warn) → uses common/components Badge ✅
- `TweetVerdictBadge({ verdict })` — verdict → Badge tone
- `DataFreshnessBadge({ stale, mock })` — badge only when stale or mock
- `CurveProgress({ progress })` — bonding-curve fill bar
- `ScoreBreakdown({ score })` — total + 4 sub-scores, reasons, risks → uses StatTile
- `TokenTable({ tokens, onSelect })` — its own MUI Table, written before the shared `DataTable` was implemented (⬜ move onto it, as PositionTable did), empty message inside ✅
- `VerifyTweetForm({ onSubmit })` — react-hook-form + zodResolver
  - `VerifyTweetSchema` ✅ → components/verifyTweet.schema.ts
