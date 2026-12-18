# backend/src/strategy — function map

> Read this BEFORE writing a function. Update it in the same change as the code.
> ✅ written · ⬜ planned · `→ path` = defined in another file.

Voie B, text → rule. The backend is customs + orchestrator, never builder: the C++ parses the rule
at POST /api/backtest/rule.

## controllers/strategy.controller.ts
- `StrategyController.parse(body)` — POST /api/strategy/parse, @HeavyRoute() (shares the per-IP backtest budget) ✅
  - `StrategyParseService.parse(text)` ✅ → services/strategy-parse.service.ts

## services/strategy-parse.service.ts
- `parse(text)` — one at a time (busy → AiUnavailableError 503), overall budget MAX_PARSE_DURATION_MS ✅
  - `generate(text, deadline)` — repair loop, ≤ MAX_PARSE_ATTEMPTS AI calls → {rule, attempts} | RuleGenerationError (422) ✅
  - `buildSystemPrompt(schema)` ✅ → utils/build-prompt.ts
  - `ask(messages, deadline)` — one AI call with the time left (none left → 503); transport failure → 503, no retry ✅
    - `chat(OLLAMA_URL, req)` ✅ → integrations/ollama/POST/api/chat.ts
  - `check(answer)` — ≤ MAX_RULE_BYTES → JSON syntax → schema ✅
    - `RuleSchemaProvider.validate(rule)` ✅ → providers/rule-schema.provider.ts
  - `buildRepairMessage(error)` ✅ → utils/build-prompt.ts

## providers/rule-schema.provider.ts
- `RuleSchemaProvider` — reads RULE_SCHEMA_PATH once at startup; exposes `schema` and `validate` ✅
  - `compileRuleValidator(schema)` ✅ → utils/rule-validator.ts

## utils/rule-validator.ts
- `compileRuleValidator(schema)` — ajv draft 2020-12, compiled once → (rule) => TRuleValidation ✅
  - `formatErrors(errors)` — deepest paths first, a node's own errors before the "type is not this branch's" ones (`isTypeMismatch`), duplicates dropped, MAX_RULE_ERRORS lines "<pointer> <message>" ✅

## utils/build-prompt.ts
- `buildSystemPrompt(schema)` — instructions + schema + one example ✅
- `buildRepairMessage(error)` — user message carrying the precise error ✅

## (no functions)
- `dto/` — ParseStrategyDto (text 1..2000, not blank), ParsedRuleResponseDto
- `errors/strategy.errors.ts` — RuleGenerationError (422), AiUnavailableError (503)
- `interfaces/strategy.interface.ts` — TRuleValidation, IParsedRule
- `strategy.constants.ts` — MAX_PARSE_ATTEMPTS, MAX_PARSE_DURATION_MS, MAX_STRATEGY_TEXT_LENGTH, MAX_RULE_ERRORS

## test/smoke/ — opt-in smoke test with a real Ollama (never in `make test-backend` nor the CI)
Run it with `OLLAMA_MODEL=… make smoke-ollama` (= `npm run smoke:ollama`, `OLLAMA_SMOKE=1`; the `*.smoke-spec.ts` name is outside jest's default testRegex). It measures, it does not gate.
- `ollama-smoke.smoke-spec.ts` — per sentence: POST /api/strategy/parse (status, attempts, time) → POST /api/backtest/rule on frozen candles (status, numTrades); writes `backend/smoke-reports/ollama-smoke-<date>.md` (git-ignored) and prints the summary ✅
  - `runSentence(sentence)` — one row of the report ✅
  - `collectTypes(rule)` — every node type of a rule tree, to tell whether the AI used the indicators the sentence names ✅
  - `smokeEnv()` — OLLAMA_URL (default http://localhost:11434) and OLLAMA_MODEL (required) over `testEnv` ✅
  - uses `createTestApp(env, candles)` + `MARKET` from test/utils/test-app.ts, `MAX_PARSE_ATTEMPTS` (a 422 = all attempts used; a 503 = attempts unknown, "—") ✅
- `ollama-smoke.corpus.ts` — `SMOKE_CORPUS`: 13 French sentences (SMA cross → SAR, ULTOSC, MFI, OBV, A/D, ADOSC, TYPPRICE, TRANGE) with the node types each should produce ✅
- `ollama-smoke.candles.ts` — `smokeCandles()`: 600 seeded daily OHLCV bars, same on every run ✅
- `ollama-smoke.report.ts` — `ISmokeRow`, `classifyParse(status, detail)` (200 valid · 422 invalid · 503 told apart by detail: absent / slow / busy), `renderTable(rows)`, `summarize(rows)`, `renderReport(rows, meta)` ✅
- `test/utils/test-app.ts` (shared by the e2e specs and the smoke) — `createTestApp(env, candles?, overrides?)` = AppModule + configureApp, market data and any provider replaceable ✅ · `MARKET` = the market part of every backtest request of the tests ✅
