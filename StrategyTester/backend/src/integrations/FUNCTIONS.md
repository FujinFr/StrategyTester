# backend/src/integrations — function map

> Read this BEFORE writing a function. Update it in the same change as the code.
> Rule: `integrations/<api>/<HTTP METHOD>/<path…>/<file>.ts` — ONE file = ONE function = ONE
> request shape. A strict path change = a new folder; the same path with another body `type`
> (Hyperliquid `POST /info`) = a sibling file. `interfaces/` and `errors/` sit at the `<api>/` level.
> ✅ written · ⬜ planned · `→ path` = defined in another file.

## hyperliquid/POST/info/candle-snapshot.ts
- `candleSnapshot(infoUrl, req)` — one `POST <HYPERLIQUID_INFO_URL> {type:"candleSnapshot"}` call, response zod-validated; throws HyperliquidRequestError ✅
  - (private) `post(body)` — fetch + 10 s timeout + non-2xx check ✅
  - (private) `readJson(response)` ✅

## hyperliquid/ (no functions)
- `interfaces/hyperliquid.interface.ts` — IHyperliquidCandle, IHyperliquidCandleSnapshotRequest, THyperliquidInterval
- `errors/hyperliquid.errors.ts` — HyperliquidRequestError
- `hyperliquid.constants.ts` — HYPERLIQUID_TIMEOUT_MS (the URL lives in the env, never in code)
