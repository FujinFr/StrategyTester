# backend/src/config — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## env.ts
- `loadEnv(source = process.env)` — parses PORT, ENGINE_LIB_PATH, HYPERLIQUID_INFO_URL, OLLAMA_URL, OLLAMA_MODEL, RULE_SCHEMA_PATH, CORS_ORIGIN with Zod; throws if invalid ✅

## config.constants.ts
- `ENV` — injection token of the validated env (constant, no function)
