# memecoin/api/src/common — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## filters/api-exception.filter.ts
- `ApiExceptionFilter.catch(exception, host)` — turns any error into RFC 9457 problem details (`IProblemDetails`); 5xx are logged, never leaked ✅
  - `classify(exception)` — status + detail: domain error → `domainErrorStatus`; HttpException → its own status; body-parser → its 4xx; anything else → 500 "Internal error" ✅
    - `domainErrorStatus(error)` — the domain errors of the modules: invalid cursor / cursor mismatch / invalid time range / invalid instant → 400; token / position / wallet not found → 404; wallet already watched → 409 ✅
    - `httpDetail(exception)` — joins ValidationPipe messages into one string ✅
    - `isBodyParserError(exception)` — Express body-parser http-errors (413 too large, 400 bad JSON) keep their 4xx ✅

## guards/admin.guard.ts
- `AdminGuard.canActivate(context)` — Bearer `ADMIN_API_TOKEN` (scheme case-insensitive) compared with `safeEqual`; 401 when missing or wrong, checked before the validation pipes ✅ (used by `WalletsController` POST/DELETE)
  - `safeEqual` → src/utils/timing-safe.ts

## validators/
- `is-solana-address.validator.ts` — `IsSolanaAddress()`: class-validator decorator, base58 decoding to 32 bytes (`isAddress` of @solana/addresses) ✅
- `is-iso-date-time.validator.ts` — `IsIsoDateTime()` + `parseIsoDateTime(value)`: only `YYYY-MM-DDTHH:mm:ss(.s{1,3})?(Z|±hh:mm)` and a real calendar day; returns the `Date` or undefined ✅

## interfaces/
- `problem-details.interface.ts` — `IProblemDetails` · `throttle.constants.ts` — `ONE_MINUTE_MS` — types/constants only
- rate limit: no code of ours, `ThrottlerGuard` (@nestjs/throttler); its 429 goes through `ApiExceptionFilter` (problem+json); the throttler is unnamed, so it already writes the standard `Retry-After`

## pagination/ — keyset pagination shared by every list (tokens, history, paper positions, watched wallets): extend, never copy ✅
- `dto/page-query.dto.ts` — `PageQueryDto`: `limit` 1..200 (default 50) + opaque `cursor` (≤ 200 chars)
- `interfaces/cursor.interface.ts` — `ICursor { at, id }`
- `errors/pagination.errors.ts` — `InvalidCursorError` (400, the cursor does not decode) · `CursorMismatchError` (400, issued for another list or order)
- `utils/cursor.utils.ts`
  - `encodeCursor(at, id, order?)` — base64url `{ at: ISO, id: hex, o?: order }`
  - `decodeCursor(cursor, order?)` — `InvalidCursorError` on anything else; `CursorMismatchError` unless the cursor's `o` equals `order` (same order when given, none when absent)
    - `parseJson(cursor)` · `invalidCursor()` (private)
  - `splitPage(rows, limit)` — rows fetched as `limit + 1` → `{ page, hasMore }`
