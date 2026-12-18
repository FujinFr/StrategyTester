# modules/paper — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

Read side only: the Rust worker is the only writer of `paperpositions` and `papertrades` (collection names = Mongoose defaults, as for tokens).
An amount is a u64 in lamports (or smallest token units): `Decimal128` in Mongo, a decimal STRING on the wire, a BigInt for any arithmetic — never a `number`.
`unevaluable` is a status (no computable price), never a price of 0; it never counts in the PnL.

## controllers/paper.controller.ts
- `PaperController.list(query)` — GET /positions?status=&cursor=&limit= ✅ → `PaperService.list`
- `PaperController.get(params)` — GET /positions/:id ✅ → `PaperService.get`
- `PaperController.portfolio()` — GET /portfolio ✅ → `PaperService.portfolio`
- /performance · POST /paper-trading/start|stop ⬜ (no route yet)

## services/paper.service.ts
- `PaperService.list(query)` — page of positions, newest first, `nextCursor` null on the last page; 400 on a bad cursor ✅
  - `decodeCursor`, `encodeCursor`, `splitPage` → src/common/pagination/utils/cursor.utils.ts
  - `PaperRepository.list`
  - `toPositionDto` → utils/paper-mapper.utils.ts
- `PaperService.get(id)` — position + its trades oldest first; `PositionNotFoundError` (404) when unknown ✅
  - `PaperRepository.findById` · `PaperRepository.tradesOf`
  - `toPositionDetailDto` → utils/paper-mapper.utils.ts
- `PaperService.portfolio()` — initial capital (`PAPER_INITIAL_CAPITAL_LAMPORTS`), realized PnL, counts by status; `unrealizedPnlLamports` and `maxDrawdownPct` are `null` (they need a current price / an equity curve, not computed yet) ✅
  - `PaperRepository.countByStatus` · `PaperService.realizedPnl`
  - `PaperService.realizedPnl()` — Σ (exit − entry) over `closedAmounts()`, in BigInt; a position whose amount is missing or not a u64 is counted in `skippedPositions`, never guessed ✅ (private)
    - `decimalToU64` → src/utils/decimal128.ts
- `PaperService.start(mode)` — 409 if already active ⬜ → `PaperRepository.setMode`
- `PaperService.stop()` ⬜ → `PaperRepository.setMode`

## repositories/paper.repository.ts
- `list(status, after, take)` — keyset on (openedAt, _id) descending, optional status; indexes `{openedAt,_id}` and `{status,openedAt,_id}` ✅
- `findById(id)` · `tradesOf(positionId)` (sorted `at`, `_id`; index `{positionId,at,_id}`) ✅
- `countByStatus()` — one `$group`, a missing status is 0 ✅
- `closedAmounts()` — streamed (lean cursor) entry/exit of the `closed` positions that have an exit amount (`$ne: null`: a missing field AND an explicit null are skipped) ✅
- `performance()` · `setMode(mode)` ⬜

## errors/paper.errors.ts (mapped to HTTP by `ApiExceptionFilter`)
- `PositionNotFoundError` (404) — no functions

## entities/ · dto/ · interfaces/ · utils/
- `entities/paper-position.entity.ts` — `PaperPosition`, `PaperPositionSchema` (+ the two keyset indexes) ✅
- `entities/paper-trade.entity.ts` — `PaperTrade`, `PaperTradeSchema` (+ the `positionId` index) ✅
- `dto/paper.dto.ts` — `ListPositionsQueryDto` (extends `PageQueryDto` → src/common/pagination/dto/page-query.dto.ts), `PositionParamsDto` (`@IsMongoId`) ✅
- `dto/paper-response.dto.ts` — `PositionDto`, `TradeDto`, `PositionDetailDto`, `PositionPageDto`, `PortfolioDto` ✅
- `interfaces/paper-records.interface.ts` — `IPositionRecord`, `ITradeRecord`, `IClosedAmounts`, `IRealizedPnl`, `IStatusCounts` ✅
- `utils/paper-mapper.utils.ts` — `toPositionDto`, `toTradeDto`, `toPositionDetailDto` (amounts via `decimalToString`) ✅
