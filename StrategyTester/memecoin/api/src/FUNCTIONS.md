# memecoin/api/src (root files, utils, interfaces) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

Layout mirrors `backend/src`: one Nest module per domain in `modules/`, each with its own FUNCTIONS.md
(controllers/ · services/ · repositories/ · dto/ · entities/ · interfaces/ · utils/ · errors/). All routes live under `/api/memecoin`.
Parts: `config/` · `common/` · `database/` · `modules/{health,tokens,paper,wallets,webhooks,tweets}` — each has its own FUNCTIONS.md.
Difference with the backtester: the domains sit under `modules/` (the backtester has them at the top of `src/`), and there is no `integrations/`: the API makes no outbound call (the Rust worker does).

## main.ts
- `bootstrap()` — builds the Nest app from `AppModule`, log level, Swagger on `SWAGGER_PATH` (/api/memecoin/docs), shutdown hooks, listens on PORT ✅
  - `AppModule` → app.module.ts
  - `configureApp(app)` → app.setup.ts
  - `buildOpenApiDocument(app)` → app.swagger.ts
  - `nestLogLevels(level)` → config/env.ts

## app.module.ts
- `AppModule` — purely declarative: ConfigModule (`configModuleOptions`), ThrottlerModule (`throttlerOptions`) + `ThrottlerGuard` as APP_GUARD, DatabaseModule, then every domain module ✅

## app.swagger.ts
- `buildOpenApiDocument(app, extraModels?)` — the OpenAPI document served on `SWAGGER_PATH`; shared by main.ts and `test/common/swagger-descriptions.e2e-spec.ts` (which passes every DTO as `extraModels`) ✅

## app.setup.ts
- `configureApp(app)` — helmet headers, the Helius route's own JSON body limit, prefix `api/memecoin`, ValidationPipe, ApiExceptionFilter (shared with the e2e tests) ✅
  - cors is not set yet ⬜

## utils/ (pure, project-wide)
- `with-timeout.ts` — `withTimeout(promise, ms, what)` — rejects when the promise has not settled after `ms` (abandons it, does not cancel it) ✅
- `timing-safe.ts` — `safeEqual(received, expected)` — constant-time compare via SHA-256 + timingSafeEqual ✅ (used by `HeliusAuthGuard`, `AdminGuard`)
- `mongo-errors.ts` — `isDuplicateKeyError(error)` — true for a MongoDB E11000 (unique index broken) ✅ (used by `JobsRepository`, `WalletsRepository`)
- `decimal128.ts`
  - `decimalToU64(amount)` — exact u64 of a Decimal128 whatever its exponent (`1E+3`, `15.0`); null for a fraction, a negative, > 2^64 − 1, NaN (NUM-12) ✅
    - `scaleToInteger(digits, exponent)` — digits × 10^exponent when integer, refuses > 20 digits before building the power ✅ (private)
  - `decimalToString(amount)` — response text of an amount: plain digits for a u64, the stored text otherwise (never rounded) ✅ (used by the tokens and paper mappers)

## interfaces/memecoin.types.ts
- `TOKEN_STATUSES`, `HISTORY_ORDERS`, `TWEET_VERDICTS`, `JOB_KINDS`, `JOB_STATUSES`, `POSITION_STATUSES`, `EXIT_REASONS`, `TRADE_SIDES` (values: the `enum` of a schema or a DTO) and their types — hand-written until the Rust core generates them (ts-rs)
