# modules/wallets — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

The watch list (spec §10): which wallets are followed. A removed wallet is kept (`active: false`), never erased.
Routes under `/api/memecoin/watched-wallets`; POST and DELETE need `Authorization: Bearer ADMIN_API_TOKEN`.

## controllers/wallets.controller.ts
- `WalletsController.list(query)` — GET /watched-wallets: active wallets, newest first, keyset cursor ✅ (public)
  - `WalletsService.list`
- `WalletsController.get(params)` — GET /watched-wallets/:address: one wallet, removed ones included ✅ (public)
  - `WalletsService.get`
- `WalletsController.watch(body)` — POST /watched-wallets: 201, 409 when already watched ✅ (`AdminGuard`)
  - `WalletsService.watch`
- `WalletsController.unwatch(params)` — DELETE /watched-wallets/:address: 204, idempotent ✅ (`AdminGuard`)
  - `WalletsService.unwatch`
- `GET /wallet-trades` (trades detected by Helius) ⬜ no route yet — comes with the worker

## services/wallets.service.ts
- `WalletsService.list(query)` — one page: asks for `limit + 1` rows, the extra one only says there is a next page ✅
  - `decodeCursor` · `splitPage` · `encodeCursor` → src/common/pagination/utils/cursor.utils.ts (shared cursor, same sort key shape)
  - `WalletsRepository.listActive`
  - `toWalletDto` → utils/wallet-mapper.utils.ts
- `WalletsService.get(address)` — `WalletNotFoundError` (404) when the address was never added ✅
  - `WalletsRepository.findByAddress` · `toWalletDto`
- `WalletsService.watch(address)` — brings a removed wallet back, else inserts; `WalletAlreadyWatchedError` (409) when it is already watched ✅
  - `WalletsRepository.reactivate` · `WalletsRepository.insert` · `toWalletDto`
- `WalletsService.unwatch(address)` — deactivates; removing a removed wallet is a no-op, `WalletNotFoundError` (404) when never added ✅
  - `WalletsRepository.deactivate` · `WalletsRepository.findByAddress`
- Helius webhook address sync (`enqueueWebhookSync`) ⬜ not written: the `jobs` queue is `modules/webhooks`

## repositories/wallets.repository.ts
- `listActive(after, take)` — active wallets by (createdAt, _id) descending, from the cursor ✅
- `findByAddress(address)` — the wallet whatever its `active` flag ✅
- `reactivate(address)` — one atomic update on a removed wallet (same document, same `createdAt`); null when there is none ✅
- `insert(address)` — null on a duplicate: the unique index decides, even under concurrency ✅
  - `isDuplicateKeyError` → utils/mongo-errors.ts
- `deactivate(address)` — true when an active wallet was deactivated by this call ✅

## errors/wallets.errors.ts (mapped to HTTP by `ApiExceptionFilter`)
- `WalletNotFoundError` (404) · `WalletAlreadyWatchedError` (409) — no functions

## entities/watched-wallet.entity.ts
- `WatchedWallet` / `WatchedWalletSchema` — `address` (unique), `active`, `createdAt`, `deactivatedAt`; index `(active, createdAt, _id)` ✅

## dto/wallet.dto.ts
- `WalletDto` — `address` (body of POST, path of GET/DELETE), validated by `IsSolanaAddress` → common/validators ✅
- `ListWalletsQueryDto` — extends `PageQueryDto` (src/common/pagination/: `limit` 1–200 default 50, `cursor`) ✅

## dto/wallet-response.dto.ts
- `WatchedWalletDto` — address, active, createdAt, deactivatedAt (ISO strings) ✅
- `WatchedWalletPageDto` — `items`, `nextCursor` ✅

## interfaces/wallet-records.interface.ts
- `IWalletRecord` — a wallet as `lean()` returns it ✅

## utils/wallet-mapper.utils.ts
- `toWalletDto(wallet)` — record → response DTO, dates as ISO strings ✅
