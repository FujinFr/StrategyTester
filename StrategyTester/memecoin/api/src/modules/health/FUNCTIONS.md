# memecoin/api/src/modules/health — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## health.controller.ts
- `healthController` — `GET /health` (under `/api/memecoin`): 200 `{ ok: true, db: 'up' }`, 503 `{ ok: false, db: 'down' }` ✅
  - `HealthService.check()` ✅

## health.service.ts
- `HealthService.check()` — never throws: ping ok → up, any error or timeout → down (logged as a warning) ✅
  - `HealthRepository.ping()` ✅

## health.repository.ts
- `HealthRepository.ping()` — `connection.db.admin().ping()`, bounded by `PING_TIMEOUT_MS` (2 s); throws at once when the connection has never succeeded (`db` undefined) ✅
  - `withTimeout` → utils/with-timeout.ts

## health.dto.ts
- `HealthUpResponse`, `HealthDownResponse` — Zod schemas of the 200 and 503 bodies; `HealthStatus` — their union
