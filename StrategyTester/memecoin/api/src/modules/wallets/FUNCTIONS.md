# memecoin/api/src/modules/wallets — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## wallets.controller.ts
- `walletsController` — POST/DELETE /watched-wallets (admin), GET /wallet-trades ⬜

## wallets.service.ts
- `WalletsService.watch(address)` — 409 if already watched ⬜
  - `isAddress` (@solana/addresses) · `WalletsRepository.add` · `enqueueWebhookSync`
- `WalletsService.unwatch(address)` ⬜ → `WalletsRepository.remove` · `enqueueWebhookSync`

## wallets.repository.ts
- `add(address)` · `remove(address)` · `listTrades(limit, cursor)` · `enqueueWebhookSync()` ⬜
