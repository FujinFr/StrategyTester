# modules/wallets — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## controllers/wallets.controller.ts
- `WalletsController` — POST/DELETE /watched-wallets (admin), GET /wallet-trades ⬜ (no route yet)

## services/wallets.service.ts
- `WalletsService.watch(address)` — 409 if already watched ⬜
  - `isAddress` (@solana/addresses) · `WalletsRepository.add` · `enqueueWebhookSync`
- `WalletsService.unwatch(address)` ⬜ → `WalletsRepository.remove` · `enqueueWebhookSync`

## repositories/wallets.repository.ts
- `add(address)` · `remove(address)` · `listTrades(limit, cursor)` · `enqueueWebhookSync()` ⬜

## dto/wallet.dto.ts
- `WalletDto` — `address`
