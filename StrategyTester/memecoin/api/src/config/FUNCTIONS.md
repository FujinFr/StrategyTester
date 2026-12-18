# memecoin/api/src/config — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## env.ts
- `validateEnv(source)` — Zod-validated env (PORT, LOG_LEVEL, MONGODB_URI, ADMIN_API_TOKEN, HELIUS_WEBHOOK_AUTH_SECRET, `RATE_LIMIT_PER_MIN` default 120, `PAPER_INITIAL_CAPITAL_LAMPORTS` a u64 as digits, default 10 SOL): the `validate` hook of ConfigModule; throws when invalid ✅
- `nestLogLevels(level)` — LOG_LEVEL → Nest log levels ✅

## config.options.ts
- `configModuleOptions` — options of `ConfigModule.forRoot`: global, `validate: validateEnv`, `.env` ignored under jest (`NODE_ENV=test`); evaluated when the file is imported ✅ (constant, no function)

## throttler.config.ts
- `throttlerOptions(config)` — `useFactory` of ThrottlerModule: one global limit per IP, `RATE_LIMIT_PER_MIN` per minute ✅
