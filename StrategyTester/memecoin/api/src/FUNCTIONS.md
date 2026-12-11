# memecoin/api/src (root, config, db, plugins, utils) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Each folder of `modules/` has its own FUNCTIONS.md. ✅ items are written; the rest is ⬜ (stubs).

## main.ts
- top-level — `loadEnv()` → `buildServer(env)` → `app.listen`

## server.ts
- `buildServer(env)` — Fastify app, Zod compilers, DB, then one register per module under `/api/memecoin`; only `healthController` is registered so far ✅ (partial)
  - `createConnection(uri, log)` → db/connection.ts ✅ (closed in the `onClose` hook, forced)
  - `healthController` → modules/health ✅
  - `securityPlugin` · `adminAuthPlugin` → plugins/ ⬜ (not registered yet)
  - every other `*Controller` → modules/ ⬜ (not registered yet)

## config/env.ts
- `loadEnv(source)` — Zod-validated env ✅

## db/connection.ts
- `createConnection(uri, log)` — Mongoose connection (`serverSelectionTimeoutMS` 5 s, `autoIndex` off); registers the models, logs 'error' and 'disconnected' as warnings (an unhandled 'error' event would kill the process), then connects and runs `syncIndexes()` in the background. Never throws, never waits for the database: a database down at boot is answered by /health (503) ✅

## db/entities/ (the models ARE the schema: no migration, indexes come from `syncIndexes`)
- `token.entity.ts` — `Token extends Document<any>` + `TokenSchema`: `mint` (unique), name, symbol, creator, created_at, `status` (default 'watched') ✅
- `curve-snapshot.entity.ts` — `CurveSnapshot extends Document<any>` + `CurveSnapshotSchema`: `token` (ref Token `_id`), ts, 4 reserves in Decimal128, complete; unique index { token: 1, ts: 1 } ✅

## plugins/
- `securityPlugin(app)` — helmet, cors, rate limit ⬜
- `adminAuthPlugin(app, token)` — `requireAdmin` preHandler (Bearer) ⬜
  - `safeEqual` → utils/timing-safe.ts

## utils/with-timeout.ts
- `withTimeout(promise, ms, what)` — rejects when the promise has not settled after `ms` (abandons it, does not cancel it) ✅

## utils/timing-safe.ts
- `safeEqual(received, expected)` — constant-time compare via SHA-256 + timingSafeEqual ⬜

## interfaces/memecoin.types.ts
- `TOKEN_STATUSES` (value, the `enum` of the Token schema), `TokenStatus` (its type), `TweetVerdict` — types
