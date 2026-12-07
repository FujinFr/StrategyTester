# backend/src/integrations — function map

> Read this BEFORE writing a function. Update it in the same change as the code.
> Rule: `integrations/<api>/<HTTP METHOD>/<path…>/<file>.ts` — ONE file = ONE function = ONE
> request shape. A strict path change = a new folder; the same path with another body `type`
> (Hyperliquid `POST /info`) = a sibling file. `interfaces/` and `errors/` sit at the `<api>/` level.
> ✅ written · ⬜ planned · `→ path` = defined in another file.

## common/ (shared by every API)
- `readJson(response)` — JSON body or IntegrationRequestError ✅ → common/read-json.ts
- `postJson(url, headers, body, timeoutMs, toError)` — fetch POST JSON, timeout, non-2xx → the API's own error ✅ → common/post-json.ts
- `IntegrationRequestError` — base of every integration failure (market-data maps it to 503) → common/errors/integration.errors.ts

## hyperliquid/POST/post.ts (shared by every Hyperliquid POST; not an endpoint)
- `post(url, headers, body)` — 10 s timeout, errors as HyperliquidRequestError ✅
  - `postJson(...)` ✅ → common/post-json.ts

## hyperliquid/POST/info/candle-snapshot.ts
- `candleSnapshot(infoUrl, req)` — one `POST <HYPERLIQUID_INFO_URL> {type:"candleSnapshot"}` call, response zod-validated ✅
  - `post(url, headers, body)` ✅ → ../post.ts
  - `readJson(response)` ✅ → common/read-json.ts

## hyperliquid/POST/info/meta.ts
- `meta(infoUrl)` — one `POST <HYPERLIQUID_INFO_URL> {type:"meta"}`, returns the coin names (delisted included), zod-validated ✅
  - `post(url, headers, body)` ✅ → ../post.ts
  - `readJson(response)` ✅ → common/read-json.ts

## hyperliquid/ (no functions)
- `interfaces/hyperliquid.interface.ts` — IHyperliquidCandle, IHyperliquidCandleSnapshotRequest, THyperliquidInterval
- `errors/hyperliquid.errors.ts` — HyperliquidRequestError (extends IntegrationRequestError)
- `hyperliquid.constants.ts` — HYPERLIQUID_TIMEOUT_MS (the URL lives in the env, never in code)

## ollama/POST/api/chat.ts
- `chat(baseUrl, req, timeoutMs = OLLAMA_TIMEOUT_MS)` — one non-streaming `POST <OLLAMA_URL>/api/chat` (temperature 0, `format` = JSON Schema), returns the assistant text ✅
  - `postJson(...)` ✅ → common/post-json.ts
  - `readJson(response)` ✅ → common/read-json.ts

## ollama/ (no functions)
- `interfaces/ollama.interface.ts` — IOllamaMessage, IOllamaChatRequest, TOllamaRole
- `errors/ollama.errors.ts` — OllamaRequestError (extends IntegrationRequestError)
- `ollama.constants.ts` — OLLAMA_TIMEOUT_MS (URL and model live in the env)
