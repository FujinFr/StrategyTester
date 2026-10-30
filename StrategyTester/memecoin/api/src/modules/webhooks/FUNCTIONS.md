# memecoin/api/src/modules/webhooks — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## helius.controller.ts
- `heliusWebhookController` — POST /webhooks/helius: secret (401), Zod body (400), 200 at once ⬜
  - `safeEqual` → utils/timing-safe.ts
  - `HeliusWebhookService.accept(events)` ⬜

## helius.service.ts
- `HeliusWebhookService.accept(events)` ⬜ → `JobsRepository.enqueueWalletEvent` (one per event)

## jobs.repository.ts
- `JobsRepository.enqueueWalletEvent(event)` — idempotent on the tx signature ⬜

## helius.dto.ts
- `HeliusEvent`, `HeliusWebhookBody` — Zod schemas
