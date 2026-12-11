# modules/webhooks — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## controllers/helius.controller.ts
- `HeliusController` — POST /webhooks/helius: secret (401, `safeEqual` → utils/timing-safe.ts), body (400), 200 at once ⬜ (no route yet)
  - `HeliusWebhookService.accept(events)` ⬜

## services/helius-webhook.service.ts
- `HeliusWebhookService.accept(events)` ⬜ → `JobsRepository.enqueueWalletEvent` (one per event)

## repositories/jobs.repository.ts
- `JobsRepository.enqueueWalletEvent(event)` — idempotent on the tx signature ⬜

## dto/helius-webhook.dto.ts
- `HeliusEventDto` (+ `HeliusNativeTransferDto`, `HeliusTokenTransferDto`) — class-validator + Swagger-documented DTOs of one event; the body is an array of them
