# memecoin/api/src/database — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned · `→ path` = defined in another file.

The entities (modules/*/entities) are the schema: no migration, `syncIndexes` builds the indexes.

## database.module.ts
- `DatabaseModule` — declarative: `MongooseModule.forRootAsync({ useFactory: mongooseOptions })` + provider `DatabaseLifecycle` ✅

## mongoose.config.ts
- `mongooseOptions(config)` — MONGODB_URI from ConfigService, `serverSelectionTimeoutMS` (`SERVER_SELECTION_TIMEOUT_MS`, 5 s), `autoIndex` off,
  lazy connection (the app starts with the database down: /health says 503), `connectionFactory: watchConnection` ✅
  - `watchConnection(connection)` — logs 'error' and 'disconnected' (an unhandled 'error' event kills the process) ✅

## services/database-lifecycle.service.ts
- `DatabaseLifecycle.onApplicationBootstrap()` — once connected, `syncIndexes()` builds every index declared by the entities; `indexesSynced` settles (never rejects) when done ✅
- `DatabaseLifecycle.onModuleDestroy()` — forced close of the connection (does not wait for a silent server) ✅
- Known limit: a first connection that fails is not retried (Mongoose does not reconnect after a failed initial connect) → /health stays 503 until a restart.
