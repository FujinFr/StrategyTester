# memecoin/api/src (root, config, db, plugins, utils) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Each folder of `modules/` has its own FUNCTIONS.md. Everything here is ⬜ (stubs).

## main.ts
- top-level — `loadEnv()` → `buildServer(env)` → `app.listen`

## server.ts
- `buildServer(env)` — Fastify app, Zod compilers, plugins, one register per module ⬜
  - `createDatabase(url)` → db/database.ts ✅
  - `securityPlugin` · `adminAuthPlugin` → plugins/
  - every `*Controller` → modules/

## config/env.ts
- `loadEnv(source)` — Zod-validated env ✅

## db/database.ts
- `createDatabase(connectionString)` — Kysely over pg.Pool ✅

## plugins/
- `securityPlugin(app)` — helmet, cors, rate limit ⬜
- `adminAuthPlugin(app, token)` — `requireAdmin` preHandler (Bearer) ⬜
  - `safeEqual` → utils/timing-safe.ts

## utils/timing-safe.ts
- `safeEqual(received, expected)` — constant-time compare via SHA-256 + timingSafeEqual ⬜

## interfaces/memecoin.types.ts
- `TokenStatus`, `TweetVerdict` — types only
