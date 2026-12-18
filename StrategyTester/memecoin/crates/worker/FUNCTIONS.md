# memecoin/crates/worker (Rust) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Role: ingestion, pipeline, paper trading — adapters hold no business rule. READ-ONLY: it never signs
nor sends a transaction. The worker creates no index: the API's `syncIndexes` owns schema and indexes.

## main.rs — binary
- ✅ `main()` — settings → signal task (before any slow step) → Mongo client (`server_selection_timeout` 5 s unless the URI sets one) + ping → waits up to 2 min for the unique `tokens.mint` index (`wait_until_ready`), then refuses to start without it → `run_ingestion`
  - ✅ `cancel_on_signal(token)` — Ctrl-C / SIGTERM → `token.cancel()`
  - → `Settings::from_env`, `wait_until_ready(unique_mint_index_exists)`, `MongoTokenSink::new`, `run_ingestion`

## config/settings.rs — environment, validated at start
- ✅ `Settings::from_env()` / `from_environment(env)` — `MONGODB_URI`, `PUMPPORTAL_WS_URL`, `RECONNECT_MIN_MS`, `RECONNECT_MAX_MS`, `IDLE_TIMEOUT_SECS`, and the optional snapshot block (below)
  - ✅ `validate(raw)` → `database_name(uri)` (the URI must name the database) · `check_ws_url(variable, url)` (ws/wss + host; names the variable) · `snapshot_settings(raw)`
- ✅ `Secret` — `Debug`/`Display` print `***`; `expose()` only where the value goes to a driver
- ✅ `ws_host_for_logs(url)` — host only, safe to log
- ✅ `snapshot_settings(raw) -> Option<SnapshotSettings>` — `None` without `HELIUS_WS_URL` (empty = absent; the other snapshot variables are then not range-checked); `SNAPSHOT_WINDOW_SECS` 1..=86400 (default 120), `SNAPSHOT_DEGRADED_WINDOW_SECS` 1..=window (60), `SNAPSHOT_MAX_LIVE` 1..=1000 (900), `HELIUS_MONTHLY_CREDITS` > 0 (1 000 000), `HELIUS_BUDGET_PERCENT` 1..=100 (80)

## services/credit_meter.rs — Helius credit meter (pure, ADR-018)
- ✅ `CreditMeter::new(monthly_credits, percent)` · `record_bytes(bytes, now) -> Option<BudgetMode>` (20 µcredits/byte, u128) · `evaluate(now) -> Option<BudgetMode>` (Some = transition) · `mode()` · `used_credits()` · `used_micro_credits()`
  - ✅ `monotonic(now)` (the clock never goes back) → `roll_month(now)` (new UTC month = count reset; window cached) → `month_window(now)` · `reassess(now)` → `millis`
  - `BudgetMode{Normal, Degraded}` — Degraded iff used > percent % of the linear allowance AND > 1 % of the month; back to Normal under 95 % of the threshold (hysteresis)
- Tests: `credit_meter_tests.rs` (exact boundaries, leap February, clock going back, hysteresis, proptests)

## handlers/ · services/ · integrations/pumpportal/ · repositories/ — discovery of new tokens
- ✅ `integrations/pumpportal/new_token.rs` `parse_new_token(&str) -> Result<NewTokenEvent, ParseError>` — pure; requires `txType == "create"`, `mint`, `traderPublicKey`, `name`, `symbol` (the last two cleaned, not refused; refused only if empty once cleaned); numeric fields deliberately NOT read (units unconfirmed)
  - ✅ `is_base58_address` · `sanitize_text` (drops control chars + every `Default_Ignorable_Code_Point` — zero-width, bidi, BOM, tags, variation selectors —, trims, caps at 256 chars) → `is_default_ignorable` · `is_line_break` (U+2028/2029) · `snippet` → `utils/text.rs` (bounded, control chars dropped); a server notice is cleaned the same way
- ✅ `repositories/token_sink.rs` `trait TokenSink { record(&NewTokenEvent, received_at) -> Result<RecordOutcome, SinkError> }` — idempotent per mint · `RecordOutcome{Inserted, AlreadyKnown}` · `SinkError{message, transient}` — `SinkError::transient` (database failing: retried, counted by the breaker) / `SinkError::rejected` (this document refused: neither)
- ✅ `services/breaker.rs` `SinkBreaker` — circuit breaker in front of the sink, lives across sessions: `gate(now) -> Gate{Write, Skip}` (skips counted) · `on_success() -> skipped` (the database answered — a write or a refusal: closes) · `on_failure(now) -> opened` · `skipped_so_far()` (running gap, not reset) · `BreakerConfig{open_after: 3, cooldown: 30 s}`
- ✅ `handlers/ingest.rs` `run_ingestion(config, &sink, &cancel)` — reconnect loop (backon: exponential, jitter, reset after a healthy session)
  - ✅ `IngestConfig{url, reconnect_min, reconnect_max, idle_timeout, healthy_after, sink_breaker, sink_timeout}` · `SessionEnd{Cancelled, Closed, Failed}` (+ `reason()`)
  - ✅ `run_session` — connect (timeout) → send `SUBSCRIBE_NEW_TOKEN` → read loop (`biased` `select!`: cancellation first); idle = no TEXT message for `idle_timeout` (pings do not count); each write bounded by `IngestConfig.sink_timeout` (`SINK_TIMEOUT`, 10 s in prod, retries included) and cancellable
    - ✅ `handle_text(text, &sink, &mut breaker, received_at)` — parse, breaker gate (open → token skipped at once), record; `received_at` taken at reception; never stops the loop
      - ✅ `note_lost_token(breaker)` — a lost token (transient error after retries, or `sink_timeout`) feeds the breaker; logs at `warn` each time it (re)opens, with `skipped_so_far`. A refused token (`SinkError::rejected`) is neither retried nor counted
      - ✅ `note_database_answered(breaker)` — a write or a refusal: `on_success()` closes the breaker, logs the skipped tokens once
      - ✅ `record_with_retry(sink, event, received_at)` — `SINK_ATTEMPTS` (3) tries in all (transient errors only), short `backon` exponential wait (100 ms → 1 s) between them; then the token is dropped (decision, logged)
  - ✅ `new_backoff(config)` · `socket_limits()` (256 KiB max message)

## integrations/solana_pubsub/ — Solana JSON-RPC websocket messages (pure, no socket)
- ✅ `messages.rs` `subscribe_request(id, account) -> String` — `accountSubscribe`, `encoding: base64`, `commitment: confirmed` (built with `json!`: a hostile address stays a string)
- ✅ `unsubscribe_request(id, subscription) -> String` — `accountUnsubscribe`
- ✅ `parse_incoming(&str) -> Result<Incoming, PubsubError>` — never panics; frame > `MAX_FRAME_BYTES` (16 KiB) refused before parsing; precedence `method` > non-null `error` > `result`
  - `Incoming{SubscribeAck{id, subscription}, UnsubscribeAck{id, unsubscribed}, Account(AccountUpdate), RpcError{id?, code, message}}` · `PubsubError{Malformed, FrameTooLarge, NotAnObject, Unrecognised(method?), BadField, UnsupportedEncoding, DataTooLarge, BadBase64}`
  - ✅ `parse_ack` (u64 result = subscribe, bool = unsubscribe) · `parse_error` (kept even if partly malformed) · `parse_notification` (owner must be 32–44 chars) → `u64_at` · `decode_data` (`[payload, "base64"]`; `MAX_ENCODED_CHARS` checked before decoding, `MAX_ACCOUNT_DATA_BYTES` = 1024 after) · `utils/text.rs::snippet` (120 chars, control chars dropped; shared with `pumpportal/new_token.rs`)
  - `AccountUpdate{subscription, slot, owner, data}` — `owner` lets the caller check the Pump.fun program
- Tests: `messages_tests.rs` (4 live frames captured 2026-12-17, proptests) · Dependency `base64` (added 2026-12-17, decodes account data)

## repositories/ · models/ — MongoDB side
- ✅ `models/token.rs` `TokenDoc` (mirror of `token.entity.ts`, camelCase) · `TokenStatus` (mirror of `TOKEN_STATUSES`) · built by `token_doc_from_event(event, received_at)` in `repositories/tokens.rs` (seconds/ms conversion made explicit)
- ✅ `repositories/indexes.rs` `unique_mint_index_exists(&Database)` · `unique_snapshot_index_exists(&Database)` (`curvesnapshots`, keys `token, capturedAt`) — start-up guards; both = `unique_index_exists(db, collection, keys)`: a unique, non-partial index on exactly those keys, in that order (missing collection = `false`); the worker still creates NO index
  - ✅ `has_unique_index(&[IndexModel], keys)` (pure) → `is_ordered_key_list` → `is_direction` (1 / -1, any numeric spelling) · `is_namespace_not_found` (code 26)
  - ✅ `TOKENS_COLLECTION` · `SNAPSHOTS_COLLECTION` (`pub(crate)`, re-exported by `repositories/mod.rs`; also used by `tokens.rs` and `curve_snapshots.rs`)
- ✅ `repositories/wait.rs` `wait_until_ready(what, check, WaitSchedule, &cancel) -> Result<Readiness{Ready, GaveUp, Cancelled}, E>` — start-up wait, 1 s doubling to 10 s, 2 min at most; a failing check ends it (not retried)
- ✅ `repositories/tokens.rs` `MongoTokenSink::record` — `update_one({mint}, {$setOnInsert}).upsert(true)`; duplicate-key error (`utils/mongo.rs::is_duplicate_key`, code 11000) = already known · `is_rejection_of_this_document` (write error — unless labelled `RetryableWriteError` or a node-unavailable code (`is_node_unavailable_code`, `NODE_UNAVAILABLE_CODES`: 189, 10107, 11602, 91, 50…) —, invalid argument, BSON serialisation → `rejected`; anything else → `transient`)

Tests: unit in each module · `tests/ingest_loop.rs` (fake WS server on 127.0.0.1, `FakeSink` / `FlakySink` / `BrokenSink` / `HangingSink` / `RejectingSink` / `ScriptedSink` (`Answer::{Fail, Refuse}` per call); `Script::WaitThenHold` for a delayed connection) · `tests/tokens_repository.rs` (3 tests, `#[ignore]`, need `MONGODB_TEST_URI` — see the file header) · `tests/common/mod.rs` (helpers).

Dependencies: the worker no longer lists `reqwest`, `governor`, `helius`, `pump-rust-client` (unused; `pump-rust-client` can build transactions, which this read-only worker must never do). They come back with the wave that uses them.

## integrations/pumpfun/ · models/ · repositories/ · services/ — bonding-curve snapshots (ADR-018, waves W1…W8)
- ✅ `integrations/pumpfun/bonding_curve.rs` `decode_bonding_curve(&[u8]) -> Result<DecodedCurve, DecodeError>` — pure; checks the 8-byte `DISCRIMINATOR`, then `quote_mint` (offset 83): not SOL → `DecodedCurve::OtherQuote` (no state, cannot be priced as SOL); SOL → `Sol(CurveState)` with the 4 reserves read by NAME (on-chain order is token then quote) and `complete` (0/1 else `BadCompleteFlag`); trailing bytes accepted; `TooShort` below `MIN_ACCOUNT_LEN` (115)
  - ✅ `is_sol_quote(mint)` — default pubkey (seen live) or wrapped SOL
  - ✅ `read_u64` · `read_bool` · `read_pubkey` → `read_array::<N>(data, offset)` (never panics)
  - ✅ `DecodedCurve{Sol(CurveState), OtherQuote}` · `DecodeError{TooShort, BadDiscriminator, BadCompleteFlag}`
- ✅ `models/curve_snapshot.rs` `CurveSnapshotDoc` (mirror of `curve-snapshot.entity.ts`, camelCase) · `CurveSnapshotDoc::new(token, captured_at, &CurveState)` — ms conversion explicit
  - ✅ `u64_to_decimal128(u64)` (crate) — exact, exponent 0, via `Decimal128::from_str`
- ✅ `repositories/curve_snapshots.rs` `MongoSnapshotWriter::new(&Database)` · `write(mint, captured_at, &CurveState) -> Result<WriteOutcome, WriteError>` — `token_id(mint)` then `insert_one(CurveSnapshotDoc::new(..))`; duplicate key (11000) = `Duplicate` (idempotent per `{token, capturedAt}`); no `tokens` document = `UnknownToken` (not an error, not cached)
  - ✅ `token_id(mint)` — cache, else `find_one({mint})` projected on `_id` → `cached_id` · `remember_id` (std `Mutex`, never held across an await)
  - ✅ `TokenIdCache` (`get`, `insert`) — `mint → ObjectId`, 2 048 entries, emptied when full
  - ✅ `WriteOutcome{Inserted, Duplicate, UnknownToken}` · `WriteError{message}` (thiserror; the driver text carries no URI) · `is_duplicate_key` → `utils/mongo.rs`

- ✅ `services/curve_tracker.rs` `Tracker` — pure state machine of the follow-ups (no socket, no clock: `now: Instant` passed in); returns `Action{Subscribe{request_id, address}, Unsubscribe{request_id, subscription}, Write(Snapshot{mint, slot, captured_at, state})}`
  - ✅ `new(max_live)` (starts disconnected) · `live()` · `stats() -> TrackerStats` (counters for the W6 summary) · `next_deadline()` (may be early, never late)
  - ✅ `start(mint, address, now, window)` — known mint / full / window overflow (`checked_add`) / offline → `None` (offline: the entry waits for `on_connected`); the window is fixed per token (degraded mode only affects later tokens); the driver calls it only on `RecordOutcome::Inserted`, so a replayed creation event never restarts a token
  - ✅ `on_subscribe_ack(request_id, subscription, now)` — unknown id → `None` · entry ended, restarted or expired → `Unsubscribe` (orphan) · `on_unsubscribe_ack(request_id)` — the subscription leaves `closing`
  - ✅ `on_request_error(request_id, code) -> Option<Action>` — a refused unsubscribe is forgotten · `-32602` (`INVALID_PARAMS`) → end, `subscribe_refused` · other code → `Subscribe` again with a new id, at most `MAX_SUBSCRIBE_RETRIES` (2) per token (`subscribe_retried`), then end
  - ✅ `on_account(&AccountUpdate, now, captured_at)` — order: unrouted sub (`after_unsubscribe` if its unsubscribe is in flight, else `unknown_subscription`) → deadline reached → owner ≠ `PUMP_PROGRAM_ID` → decode (error counted, kept; `OtherQuote` ends) → older slot / same state skipped → `Write`; `complete` → `Write` then `Unsubscribe`
  - ✅ `on_tick(now)` — ends every deadline `<= now` (heap with lazy deletion) · `on_disconnected()` — all `Offline`, ids and in-flight unsubscribes forgotten · `on_connected(now)` — expire, then resubscribe the rest sorted by mint
  - ✅ `subscribe(mint) -> Option<Action>` (no panic path) · `unsubscribe(sub)` (records it in `closing`) · `count_unrouted(sub)` · `end(mint, End)` (counts why; only an `Active` link needs `Unsubscribe`) · `next_request_id()` (from 1, `wrapping_add`, never reused)
  - The driver (W5) resolves `mint → ObjectId` then calls `CurveSnapshotDoc::new`; `Snapshot.slot` only serves the late-frame filter.
- ✅ `integrations/pumpfun/bonding_curve.rs` `PUMP_PROGRAM_ID` — owner of every curve account

Tests: `curve_tracker_tests.rs` (41 tests, synthetic 206-byte accounts) · `tests/curve_snapshots_repository.rs` (5, `#[ignore]`, need `MONGODB_TEST_URI`) · cache unit tests in `curve_snapshots.rs` · `bonding_curve_tests.rs` (fixtures = a live SOL curve, its create event as oracle, and a live USDC curve, both captured on 2026-12-17) · unit tests in `curve_snapshot.rs` · proptest on random bytes and on every `u64`.

## utils/ — shared pure helpers
- ✅ `mongo.rs` `DUPLICATE_KEY` · `is_duplicate_key(&Error) -> bool` (code 11000)
- ✅ `text.rs` `SNIPPET_CHARS` (120) · `snippet(&str) -> String` — control characters dropped, then truncated; for untrusted text in errors and logs
