# modules/webhooks — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned · `→ path` = defined in another file.

## controllers/helius.controller.ts
- `HeliusController.receive(events)` — POST /webhooks/helius: `HeliusAuthGuard` (401), `ParseArrayPipe` of `HeliusEventDto` (400, whitelisted), own body limit `HELIUS_BODY_LIMIT` (413, set in app.setup.ts), global ThrottlerGuard (429), 200 `HeliusAcceptedDto` ✅
  - `HeliusWebhookService.accept(events)` ✅

## guards/helius-auth.guard.ts
- `HeliusAuthGuard.canActivate(context)` — the Authorization header against `HELIUS_WEBHOOK_AUTH_SECRET` in constant time, 401 when absent or wrong ✅
  - `safeEqual(received, expected)` → utils/timing-safe.ts

## services/helius-webhook.service.ts
- `HeliusWebhookService.accept(events)` — queues every event, returns `{ accepted, duplicates }` (a duplicate is counted, not an error) ✅
  - `JobsRepository.enqueueWalletEvent(event)` (one per event, in parallel)

## repositories/jobs.repository.ts
- `JobsRepository.enqueueWalletEvent(event)` — inserts a `walletEvent` job; false when the signature is already queued (unique index, E11000), any other error is raised ✅
  - `isDuplicateKeyError(error)` → utils/mongo-errors.ts

## entities/job.entity.ts
- `Job` / `JobSchema` — the `jobs` queue read by the Rust worker: kind, signature (unique), payload, status, createdAt, attempts ✅ (`JOB_KINDS`, `JOB_STATUSES` → interfaces/memecoin.types.ts)

## webhooks.constants.ts
- `WEBHOOKS_ROUTE`, `HELIUS_ROUTE`, `HELIUS_BODY_LIMIT` — route segments and the route's own body limit, shared by the controller and app.setup.ts ✅

## dto/helius-accepted.dto.ts
- `HeliusAcceptedDto` — the 200 answer `{ accepted, duplicates }` ✅

## dto/helius-webhook.dto.ts
- `HeliusEventDto` (+ `HeliusNativeTransferDto`, `HeliusTokenTransferDto`) — class-validator + Swagger-documented DTOs of one event; the body is an array of them ✅ (`timestamp` is the Helius Unix time in seconds: an external format, kept as received in the job payload)
