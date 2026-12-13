# backend/src (root files) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Parts: `config/` · `common/` · `engine/` · `market-data/` · `integrations/` · `backtest/` · `strategy/` — each has its own FUNCTIONS.md.

## main.ts
- `bootstrap()` — creates the Nest app (AppModule), reads the env from it, CORS, Swagger on `SWAGGER_PATH`, listens ✅
  - `app.get(ENV)` — the env validated by ConfigModule's factory (`loadEnv`) ✅ → config/config.module.ts
  - `configureApp(app)` ✅ → app.setup.ts
  - `buildOpenApiDocument(app)` ✅ → app.swagger.ts

## app.module.ts
- `AppModule` — declarative root module (no code): imports ConfigModule, ThrottlerModule.forRootAsync({ inject: [ENV], useFactory: throttlerOptions }), BacktestModule, StrategyModule; provides the global ThrottlerGuard ✅
- Module rule: a module file only holds its imports and `@Module({ imports, controllers, providers, exports })` on an empty class — no `forRoot`, constructor, lifecycle hook, const or function; factories are named functions imported from their own file.

## app.swagger.ts
- `buildOpenApiDocument(app, extraModels?)` — the OpenAPI document served on `SWAGGER_PATH` (`api/docs`); shared by main.ts and `test/common/swagger-descriptions.e2e-spec.ts` (which passes every `dto/` class as `extraModels`) ✅

## app.setup.ts
- `configureApp(app)` — helmet headers, /api prefix, ValidationPipe, ApiExceptionFilter (shared with e2e tests) ✅
