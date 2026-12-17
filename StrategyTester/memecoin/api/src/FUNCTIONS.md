# memecoin/api/src (root, config, common, database, utils) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

Layout mirrors `backend/src`: one Nest module per domain in `modules/`, each with its own FUNCTIONS.md
(controllers/ · services/ · repositories/ · dto/ · entities/ · interfaces/). All routes live under `/api/memecoin`.

## main.ts
- `bootstrap()` — builds the Nest app from `AppModule`, log level, Swagger on `SWAGGER_PATH` (/api/memecoin/docs), shutdown hooks, listens on PORT ✅
  - `AppModule` → app.module.ts
  - `configureApp(app)` → app.setup.ts
  - `buildOpenApiDocument(app)` → app.swagger.ts
  - `nestLogLevels(level)` → config/env.ts

## app.module.ts
- `AppModule` — purely declarative: ConfigModule (global, `validateEnv`; reads and validates `process.env` when the file is imported), ThrottlerModule (`throttlerOptions`) + `ThrottlerGuard` as APP_GUARD, DatabaseModule, then every domain module ✅

## app.swagger.ts
- `buildOpenApiDocument(app, extraModels?)` — the OpenAPI document served on `SWAGGER_PATH`; shared by main.ts and `test/common/swagger-descriptions.e2e-spec.ts` (which passes every DTO as `extraModels`) ✅

## app.setup.ts
- `configureApp(app)` — helmet headers, the Helius route's own JSON body limit, prefix `api/memecoin`, ValidationPipe, ApiExceptionFilter (shared with the e2e tests) ✅
  - cors is not set yet ⬜

## config/env.ts
- `validateEnv(source)` — Zod-validated env (incl. `RATE_LIMIT_PER_MIN`, default 120, and `PAPER_INITIAL_CAPITAL_LAMPORTS`, a u64 as digits, default 10 SOL): the `validate` hook of ConfigModule ✅
- `nestLogLevels(level)` — LOG_LEVEL → Nest log levels ✅

## database/
Has its own FUNCTIONS.md (module, Mongoose options, lifecycle service).

## config/throttler.config.ts
- `throttlerOptions(config)` — `useFactory` of ThrottlerModule: one global limit per IP, `RATE_LIMIT_PER_MIN` per minute ✅

## common/
- `filters/api-exception.filter.ts` — `ApiExceptionFilter`: every error → RFC 9457 problem details (`IProblemDetails`), 500 never leaks its message ✅
- `guards/admin.guard.ts` — `AdminGuard`: Bearer ADMIN_API_TOKEN (scheme case-insensitive), compared with `safeEqual`; 401 when missing or wrong, checked before the validation pipes ✅ (used by `WalletsController` POST/DELETE)
- `validators/is-solana-address.validator.ts` — `IsSolanaAddress()`: class-validator decorator, base58 decoding to 32 bytes (`isAddress` of @solana/addresses) ✅
- `validators/is-iso-date-time.validator.ts` — `IsIsoDateTime()` + `parseIsoDateTime(value)`: only `YYYY-MM-DDTHH:mm:ss(.s{1,3})?(Z|±hh:mm)` and a real calendar day; returns the `Date` or undefined ✅
- `interfaces/throttle.constants.ts` — `ONE_MINUTE_MS`
- `pagination/` — keyset pagination shared by every list (tokens, history, paper positions, watched wallets): extend, never copy ✅
  - `dto/page-query.dto.ts` — `PageQueryDto`: `limit` 1..200 (default 50) + opaque `cursor` (≤ 200 chars)
  - `interfaces/cursor.interface.ts` — `ICursor { at, id }`
  - `utils/cursor.utils.ts` — `encodeCursor(at, id, order?)` · `decodeCursor(cursor, order?)` (base64url `{ at: ISO, id: hex, o?: order }`, anything else → 400; `order` given → the cursor's `o` must match, else 400 — for the lists readable both ways) · `splitPage(rows, limit)` (rows fetched as `limit + 1` → `{ page, hasMore }`)
- rate limit: no code of ours, `ThrottlerGuard` (@nestjs/throttler); its 429 goes through `ApiExceptionFilter` (problem+json); the throttler is unnamed, so it already writes the standard `Retry-After`

## utils/with-timeout.ts
- `withTimeout(promise, ms, what)` — rejects when the promise has not settled after `ms` (abandons it, does not cancel it) ✅

## utils/timing-safe.ts
- `safeEqual(received, expected)` — constant-time compare via SHA-256 + timingSafeEqual ✅ (used by `HeliusAuthGuard`, `AdminGuard`)

## utils/decimal128.ts
- `decimalToU64(amount)` — exact u64 of a Decimal128 whatever its exponent (`1E+3`, `15.0`); null for a fraction, a negative, > 2^64 − 1, NaN (NUM-12) ✅
  - `scaleToInteger(digits, exponent)` — digits × 10^exponent when integer, refuses > 20 digits before building the power ✅ (private)
- `decimalToString(amount)` — response text of an amount: plain digits for a u64, the stored text otherwise (never rounded) ✅ (used by the tokens and paper mappers)

## utils/mongo-errors.ts
- `isDuplicateKeyError(error)` — true for a MongoDB E11000 (unique index broken) ✅ (used by `JobsRepository`, `WalletsRepository`)

## interfaces/memecoin.types.ts
- `TOKEN_STATUSES` (value, the `enum` of the Token schema), `TokenStatus` (its type), `TweetVerdict` — types
