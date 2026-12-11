# modules/tokens — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## controllers/tokens.controller.ts
- `TokensController` — GET /tokens, /tokens/:mint, /tokens/:mint/history, /opportunities ⬜ (no route yet)
  - `TokensService.list / get` ⬜

## services/tokens.service.ts
- `TokensService.list(status, limit, cursor)` ⬜ → `TokensRepository.list`
- `TokensService.get(mint)` — 404 when unknown ⬜ → `TokensRepository.findByMint`

## repositories/tokens.repository.ts (read-only: the Rust worker writes)
- `TokensRepository.list(status, limit, cursor)` · `findByMint(mint)` · `history(mint)` ⬜

## entities/ (the Mongoose entities ARE the schema: no migration, `syncIndexes` builds the indexes)
- `token.entity.ts` — `Token extends Document<any>` + `TokenSchema`: `mint` (unique), name, symbol, creator, created_at, `status` (default 'watched') ✅
- `curve-snapshot.entity.ts` — `CurveSnapshot extends Document<any>` + `CurveSnapshotSchema`: `token` (ref Token `_id`), ts, 4 reserves in Decimal128 (u64 exact), complete; unique index { token: 1, ts: 1 } ✅

## dto/tokens.dto.ts
- `MintParamsDto`, `ListTokensQueryDto` — class-validator DTOs
