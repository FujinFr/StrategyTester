# modules/health — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## controllers/health.controller.ts
- `HealthController.check(response)` — `GET /api/memecoin/health`: 200 `{ ok: true, db: 'up' }`, 503 `{ ok: false, db: 'down' }` ✅
  - `HealthService.check()` ✅

## services/health.service.ts
- `HealthService.check()` — never throws: ping ok → up, any error or timeout → down (logged as a warning) ✅
  - `HealthRepository.ping()` ✅

## repositories/health.repository.ts
- `HealthRepository.ping()` — `connection.db.admin().ping()`, bounded by `PING_TIMEOUT_MS` (2 s); throws `DatabaseNotConnectedError` at once when the connection has never succeeded (`db` undefined) ✅
  - `withTimeout` → utils/with-timeout.ts

## errors/health.errors.ts
- `DatabaseNotConnectedError` — caught by `HealthService.check` (→ `db: 'down'`), never reaches the filter — no functions

## interfaces/health.interface.ts
- `IHealthStatus` (the union of the two answers) · `PING_TIMEOUT_MS`

## dto/health-response.dto.ts
- `HealthUpDto`, `HealthDownDto` — Swagger documentation of the 200 and 503 bodies
