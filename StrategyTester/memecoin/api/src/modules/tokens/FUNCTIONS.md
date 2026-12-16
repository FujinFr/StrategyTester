# modules/tokens — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## controllers/tokens.controller.ts
- `TokensController` — one line per route, each delegates to `TokensService` ✅ (`/opportunities`: no route yet ⬜)
  - `list(query)` — GET /tokens → `TokensService.list`
  - `get(params)` — GET /tokens/:mint → `TokensService.get`
  - `history(params, query)` — GET /tokens/:mint/history → `TokensService.history`

## services/tokens.service.ts
- `TokensService.list(query)` — page of tokens, newest first; `{ items, nextCursor }` ✅
  - `decodeCursor` · `TokensRepository.list(status, after, limit + 1)` · `splitPage` · `toTokenDto` · `encodeCursor`
- `TokensService.get(mint)` — token + latest snapshot; 404 when unknown ✅
  - `requireToken(mint)` → `TokensRepository.findByMint` · `TokensRepository.latestSnapshot` · `toTokenDetailDto`
- `TokensService.history(mint, query)` — snapshots, `capturedAt` ascending (default) or descending (`order`), within [from, to], paginated ✅
  - `toRange(query)` (400 when from > to) → `toInstant(name, value)` (`parseIsoDateTime`, 400 on Invalid Date) · `decodeCursor` · `requireToken` · `TokensRepository.history` · `splitPage` · `toSnapshotDto` · `encodeCursor`

## repositories/tokens.repository.ts (read-only: the Rust worker writes; models typed with the lean records, see the file header)
- `TokensRepository.list(status, after, take)` — keyset: `(createdAt, _id)` descending, `after` = decoded cursor ✅
- `TokensRepository.findByMint(mint)` ✅
- `TokensRepository.latestSnapshot(token)` — newest `capturedAt` of a token ✅
- `TokensRepository.history(token, range, after, take, order)` — `capturedAt` asc/desc (unique per token: one index range scan forward or backward, no SORT; cursor `$gt` asc / `$lt` desc; `after.id` unused), `range` inclusive ✅

## utils/cursor.utils.ts
- `encodeCursor(at, id)` · `decodeCursor(cursor)` — opaque base64url `{ at: ISO, id: hex }`; an invalid one → `BadRequestException` (400) ✅ (also used by `WalletsService`)
- `splitPage(rows, limit)` — rows fetched as `limit + 1` → `{ page, hasMore }` ✅

## utils/token-mapper.utils.ts (entity record → response DTO; dates ISO strings, Decimal128 → exact decimal strings)
- every amount → `decimalToString` (src/utils/decimal128.ts): plain digits for a u64, the stored text otherwise ✅
- `toTokenDto(token)` · `toSnapshotDto(snapshot)` · `toTokenDetailDto(token, latest)` ✅

## interfaces/token-records.interface.ts
- `ITokenRecord` · `ISnapshotRecord` (lean results) · `ICursor` · `ITimeRange` — types

## entities/ (no comment in these files: names + `@Prop({ description })` carry the meaning; the Mongoose entities ARE the schema: no migration, `syncIndexes` builds the indexes)
- `token.entity.ts` — `Token extends Document<any>` + `TokenSchema`: `mint` (unique), name, symbol, creator, createdAt, `status` (default 'watched'); indexes { createdAt: -1, _id: -1 } and { status: 1, createdAt: -1, _id: -1 } (keyset pagination of GET /tokens) ✅
- `curve-snapshot.entity.ts` — `CurveSnapshot extends Document<any>` + `CurveSnapshotSchema`: `token` (ref Token `_id`), `capturedAt`, `virtualSolReserves` · `virtualTokenReserves` · `realSolReserves` · `realTokenReserves` in Decimal128 (u64 exact), `isCurveComplete`; unique index { token: 1, capturedAt: 1 } ✅

## dto/ (every field has `@ApiProperty({ description })`)
- `tokens.dto.ts` — `MintParamsDto` (`@IsSolanaAddress`), `PageQueryDto` (limit 1-200 default 50, cursor ≤ 200 chars), `ListTokensQueryDto` (+ status), `HistoryQueryDto` (+ from, to: `@IsIsoDateTime`, order: asc|desc default asc) ✅
- `tokens-response.dto.ts` — `TokenDto`, `CurveSnapshotDto` (u64 amounts as decimal strings), `TokenDetailDto` (+ `latestSnapshot`, nullable), `TokenPageDto`, `SnapshotPageDto` (`{ items, nextCursor }`) ✅
