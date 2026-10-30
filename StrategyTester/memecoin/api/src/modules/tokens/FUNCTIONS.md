# memecoin/api/src/modules/tokens — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## tokens.controller.ts
- `tokensController` — GET /tokens, /tokens/:mint, /tokens/:mint/history, /opportunities ⬜
  - `TokensService.list / get` ⬜

## tokens.service.ts
- `TokensService.list(status, limit, cursor)` ⬜ → `TokensRepository.list`
- `TokensService.get(mint)` — 404 when unknown ⬜ → `TokensRepository.findByMint`

## tokens.repository.ts (read-only: the Rust worker writes)
- `TokensRepository.list(status, limit, cursor)` · `findByMint(mint)` · `history(mint)` ⬜

## tokens.dto.ts
- `MintParams`, `ListTokensQuery` — Zod schemas
