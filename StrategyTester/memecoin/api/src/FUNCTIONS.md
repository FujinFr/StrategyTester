# memecoin/api/src (root, config, common, database, utils) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

Layout mirrors `backend/src`: one Nest module per domain in `modules/`, each with its own FUNCTIONS.md
(controllers/ · services/ · repositories/ · dto/ · entities/ · interfaces/). All routes live under `/api/memecoin`.

## main.ts
- `bootstrap()` — builds the Nest app, log level, Swagger on /api/memecoin/docs, shutdown hooks, listens on PORT ✅
  - `AppModule.forRoot()` → app.module.ts
  - `configureApp(app)` → app.setup.ts
  - `nestLogLevels(level)` → config/env.ts

## app.module.ts
- `AppModule.forRoot()` — ConfigModule (global, `validateEnv`), ThrottlerModule (one global limit per IP: `RATE_LIMIT_PER_MIN` per minute) + `ThrottlerGuard` as APP_GUARD, DatabaseModule, then every domain module ✅

## app.setup.ts
- `configureApp(app)` — helmet headers, prefix `api/memecoin`, ValidationPipe, ApiExceptionFilter (shared with the e2e tests) ✅
  - cors is not set yet ⬜

## config/env.ts
- `validateEnv(source)` — Zod-validated env (incl. `RATE_LIMIT_PER_MIN`, default 120): the `validate` hook of ConfigModule ✅
- `nestLogLevels(level)` — LOG_LEVEL → Nest log levels ✅

## database/database.module.ts
- `DatabaseModule` — `MongooseModule.forRootAsync`: MONGODB_URI from ConfigService, `serverSelectionTimeoutMS` 5 s, `autoIndex` off,
  lazy connection (the app starts with the database down) ✅
  - `watchConnection(connection)` — connectionFactory: logs 'error' and 'disconnected' (an unhandled 'error' kills the process) ✅
  - `onApplicationBootstrap()` — once connected, `syncIndexes()` builds every index declared by the entities; `indexesSynced` settles when done ✅
  - `onModuleDestroy()` — forced close of the connection (does not wait for a silent server) ✅
- Known limit: a first connection that fails is not retried (Mongoose does not reconnect after a failed initial connect) → /health stays 503 until a restart.

## common/
- `filters/api-exception.filter.ts` — `ApiExceptionFilter`: every error → RFC 9457 problem details (`IProblemDetails`), 500 never leaks its message ✅
- `guards/admin.guard.ts` — `AdminGuard`: Bearer ADMIN_API_TOKEN, compared with `safeEqual` ⬜ (not wired)
- `interfaces/throttle.constants.ts` — `ONE_MINUTE_MS`
- rate limit: no code of ours, `ThrottlerGuard` (@nestjs/throttler); its 429 goes through `ApiExceptionFilter` (problem+json); the throttler is unnamed, so it already writes the standard `Retry-After`

## utils/with-timeout.ts
- `withTimeout(promise, ms, what)` — rejects when the promise has not settled after `ms` (abandons it, does not cancel it) ✅

## utils/timing-safe.ts
- `safeEqual(received, expected)` — constant-time compare via SHA-256 + timingSafeEqual ⬜

## interfaces/memecoin.types.ts
- `TOKEN_STATUSES` (value, the `enum` of the Token schema), `TokenStatus` (its type), `TweetVerdict` — types
