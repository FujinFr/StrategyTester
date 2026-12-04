# backend/src (root files) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Parts: `config/` · `common/` · `engine/` · `market-data/` · `integrations/` · `backtest/` · `strategy/` — each has its own FUNCTIONS.md.

## main.ts
- `bootstrap()` — validates env, creates the Nest app, CORS, Swagger on /api/docs, listens ✅
  - `loadEnv()` ✅ → config/env.ts
  - `AppModule.forRoot(env)` ✅ → app.module.ts
  - `configureApp(app)` ✅ → app.setup.ts

## app.module.ts
- `AppModule.forRoot(env)` — root module: provides ENV globally, ThrottlerModule (default + heavy) + global ThrottlerGuard, imports BacktestModule, StrategyModule ✅

## app.setup.ts
- `configureApp(app)` — helmet headers, /api prefix, ValidationPipe, ApiExceptionFilter (shared with e2e tests) ✅
