# memecoin/crates/worker (Rust) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Role: ingestion, pipeline, paper trading — adapters hold no business rule. READ-ONLY: it never signs
nor sends a transaction. The worker creates no index: the API's `syncIndexes` owns schema and indexes.

## main.rs — binary
- ✅ `main()` — settings → signal task (before any slow step) → Mongo client (`server_selection_timeout` 5 s unless the URI sets one) + ping → refuses to start without the unique `tokens.mint` index → `run_ingestion`
  - ✅ `cancel_on_signal(token)` — Ctrl-C / SIGTERM → `token.cancel()`
  - → `Settings::from_env`, `unique_mint_index_exists`, `MongoTokenSink::new`, `run_ingestion`

## settings.rs — environment, validated at start
- ✅ `Settings::from_env()` / `from_environment(env)` — `MONGODB_URI`, `PUMPPORTAL_WS_URL`, `RECONNECT_MIN_MS`, `RECONNECT_MAX_MS`, `IDLE_TIMEOUT_SECS`
  - ✅ `validate(raw)` → `database_name(uri)` (the URI must name the database) · `check_ws_url(url)` (ws/wss + host)
- ✅ `Secret` — `Debug`/`Display` print `***`; `expose()` only where the value goes to a driver
- ✅ `ws_host_for_logs(url)` — host only, safe to log

## ingest/ — discovery of new tokens
- ✅ `event.rs` `parse_new_token(&str) -> Result<NewTokenEvent, ParseError>` — pure; requires `txType == "create"`, `mint`, `traderPublicKey`, `name`, `symbol` (the last two cleaned, not refused; refused only if empty once cleaned); numeric fields deliberately NOT read (units unconfirmed)
  - ✅ `is_base58_address` · `sanitize_text` (drops control chars + bidi overrides, trims, caps at 256 chars) → `is_direction_override` · `snippet` (bounded text for errors)
- ✅ `sink.rs` `trait TokenSink { record(&NewTokenEvent, received_at) -> Result<RecordOutcome, SinkError> }` — idempotent per mint · `RecordOutcome{Inserted, AlreadyKnown}` · `SinkError{message}`
- ✅ `run.rs` `run_ingestion(config, &sink, &cancel)` — reconnect loop (backon: exponential, jitter, reset after a healthy session)
  - ✅ `IngestConfig{url, reconnect_min, reconnect_max, idle_timeout, healthy_after}` · `SessionEnd{Cancelled, Closed, Failed}` (+ `reason()`)
  - ✅ `run_session` — connect (timeout) → send `SUBSCRIBE_NEW_TOKEN` → read loop (`biased` `select!`: cancellation first); idle = no TEXT message for `idle_timeout` (pings do not count); each write bounded by `SINK_TIMEOUT` (10 s, retries included) and cancellable
    - ✅ `handle_text(text, &sink, received_at)` — parse then record; `received_at` taken at reception; never stops the loop
      - ✅ `record_with_retry(sink, event, received_at)` — `SINK_ATTEMPTS` (3) tries in all, short `backon` exponential wait (100 ms → 1 s) between them; then the token is dropped (decision, logged)
  - ✅ `new_backoff(config)` · `socket_limits()` (256 KiB max message)

## pubsub/ — Solana JSON-RPC websocket messages (pure, no socket)
- ✅ `messages.rs` `subscribe_request(id, account) -> String` — `accountSubscribe`, `encoding: base64`, `commitment: confirmed` (built with `json!`: a hostile address stays a string)
- ✅ `unsubscribe_request(id, subscription) -> String` — `accountUnsubscribe`
- ✅ `parse_incoming(&str) -> Result<Incoming, PubsubError>` — never panics; frame > `MAX_FRAME_BYTES` (16 KiB) refused before parsing; precedence `method` > non-null `error` > `result`
  - `Incoming{SubscribeAck{id, subscription}, UnsubscribeAck{id, unsubscribed}, Account(AccountUpdate), RpcError{id?, code, message}}` · `PubsubError{Malformed, FrameTooLarge, NotAnObject, Unrecognised(method?), BadField, UnsupportedEncoding, DataTooLarge, BadBase64}`
  - ✅ `parse_ack` (u64 result = subscribe, bool = unsubscribe) · `parse_error` (kept even if partly malformed) · `parse_notification` (owner must be 32–44 chars) → `u64_at` · `decode_data` (`[payload, "base64"]`; `MAX_ENCODED_CHARS` checked before decoding, `MAX_ACCOUNT_DATA_BYTES` = 1024 after) · `snippet` (120 chars, control chars dropped; local copy of `ingest/event.rs::snippet`, to share after #129)
  - `AccountUpdate{subscription, slot, owner, data}` — `owner` lets the caller check the Pump.fun program
- Tests: `messages_tests.rs` (4 live frames captured 2026-12-17, proptests) · Dependency `base64` (added 2026-12-17, decodes account data)

## store/ — MongoDB side
- ✅ `token.rs` `TokenDoc` (mirror of `token.entity.ts`, camelCase) · `TokenStatus` (mirror of `TOKEN_STATUSES`) · `TokenDoc::from_event(event, received_at)` — seconds/ms conversion made explicit
- ✅ `indexes.rs` `unique_mint_index_exists(&Database) -> Result<bool>` — start-up guard: `tokens` has a unique, non-partial index on `mint` alone (missing collection = `false`); the worker still creates NO index
  - ✅ `has_unique_mint_index(&[IndexModel])` (pure) → `is_single_key_on_mint` · `is_namespace_not_found` (code 26) · `TOKENS_COLLECTION` (also used by `mongo_sink.rs`)
- ✅ `mongo_sink.rs` `MongoTokenSink::record` — `update_one({mint}, {$setOnInsert}).upsert(true)`; duplicate-key error (`is_duplicate_key`, code 11000) = already known

Tests: unit in each module · `tests/ingest_loop.rs` (fake WS server on 127.0.0.1, `FakeSink` / `FlakySink` / `BrokenSink` / `HangingSink`) · `tests/mongo_sink.rs` (3 tests, `#[ignore]`, need `MONGODB_TEST_URI` — see the file header) · `tests/common/mod.rs` (helpers).

Dependencies: the worker no longer lists `reqwest`, `governor`, `helius`, `pump-rust-client` (unused; `pump-rust-client` can build transactions, which this read-only worker must never do). They come back with the wave that uses them.

## snapshots/ — bonding-curve snapshots (ADR-018, waves W1…W8)
- ✅ `account.rs` `decode_bonding_curve(&[u8]) -> Result<DecodedCurve, DecodeError>` — pure; checks the 8-byte `DISCRIMINATOR`, then `quote_mint` (offset 83): not SOL → `DecodedCurve::OtherQuote` (no state, cannot be priced as SOL); SOL → `Sol(CurveState)` with the 4 reserves read by NAME (on-chain order is token then quote) and `complete` (0/1 else `BadCompleteFlag`); trailing bytes accepted; `TooShort` below `MIN_ACCOUNT_LEN` (115)
  - ✅ `is_sol_quote(mint)` — default pubkey (seen live) or wrapped SOL
  - ✅ `read_u64` · `read_bool` · `read_pubkey` → `read_array::<N>(data, offset)` (never panics)
  - ✅ `DecodedCurve{Sol(CurveState), OtherQuote}` · `DecodeError{TooShort, BadDiscriminator, BadCompleteFlag}`
- ✅ `doc.rs` `CurveSnapshotDoc` (mirror of `curve-snapshot.entity.ts`, camelCase) · `CurveSnapshotDoc::new(token, captured_at, &CurveState)` — ms conversion explicit
  - ✅ `u64_to_decimal128(u64)` (crate) — exact, exponent 0, via `Decimal128::from_str`

- ✅ `tracker.rs` `Tracker` — pure state machine of the follow-ups (no socket, no clock: `now: Instant` passed in); returns `Action{Subscribe{request_id, address}, Unsubscribe{request_id, subscription}, Write(Snapshot{mint, slot, captured_at, state})}`
  - ✅ `new(max_live)` (starts disconnected) · `live()` · `stats() -> TrackerStats` (counters for the W6 summary) · `next_deadline()` (may be early, never late)
  - ✅ `start(mint, address, now, window)` — known mint / full / window overflow (`checked_add`) / offline → `None` (offline: the entry waits for `on_connected`); the window is fixed per token (degraded mode only affects later tokens); the driver calls it only on `RecordOutcome::Inserted`, so a replayed creation event never restarts a token
  - ✅ `on_subscribe_ack(request_id, subscription, now)` — unknown id → `None` · entry ended, restarted or expired → `Unsubscribe` (orphan) · `on_unsubscribe_ack(request_id)` — the subscription leaves `closing`
  - ✅ `on_request_error(request_id, code) -> Option<Action>` — a refused unsubscribe is forgotten · `-32602` (`INVALID_PARAMS`) → end, `subscribe_refused` · other code → `Subscribe` again with a new id, at most `MAX_SUBSCRIBE_RETRIES` (2) per token (`subscribe_retried`), then end
  - ✅ `on_account(&AccountUpdate, now, captured_at)` — order: unrouted sub (`after_unsubscribe` if its unsubscribe is in flight, else `unknown_subscription`) → deadline reached → owner ≠ `PUMP_PROGRAM_ID` → decode (error counted, kept; `OtherQuote` ends) → older slot / same state skipped → `Write`; `complete` → `Write` then `Unsubscribe`
  - ✅ `on_tick(now)` — ends every deadline `<= now` (heap with lazy deletion) · `on_disconnected()` — all `Offline`, ids and in-flight unsubscribes forgotten · `on_connected(now)` — expire, then resubscribe the rest sorted by mint
  - ✅ `subscribe(mint) -> Option<Action>` (no panic path) · `unsubscribe(sub)` (records it in `closing`) · `count_unrouted(sub)` · `end(mint, End)` (counts why; only an `Active` link needs `Unsubscribe`) · `next_request_id()` (from 1, `wrapping_add`, never reused)
  - The driver (W5) resolves `mint → ObjectId` then calls `CurveSnapshotDoc::new`; `Snapshot.slot` only serves the late-frame filter.
- ✅ `account.rs` `PUMP_PROGRAM_ID` — owner of every curve account

Tests: `tracker_tests.rs` (41 tests, synthetic 206-byte accounts) · `account_tests.rs` (fixtures = a live SOL curve, its create event as oracle, and a live USDC curve, both captured on 2026-12-17) · unit tests in `doc.rs` · proptest on random bytes and on every `u64`.
