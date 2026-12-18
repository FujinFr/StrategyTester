# memecoin/crates/core (Rust) — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

Role: pure: curve maths, filters, score, tweet checks — no I/O.

## error.rs
- ✅ `CoreError` (thiserror enum): `Overflow` · `EmptyReserves` (zero divisor) · `InconsistentState` (impossible snapshot/transition) · `ZeroAmount` · `CurveComplete` · `AmountTooSmall` · `ExceedsRealReserves` · `InvalidFeeRate`
- ✅ `Result<T>` alias = `std::result::Result<T, CoreError>`

## curve.rs — Pump.fun bonding-curve maths (u64 amounts, u128 intermediates, checked_*)
- ✅ consts: `INITIAL_VIRTUAL_SOL_RESERVES` · `INITIAL_VIRTUAL_TOKEN_RESERVES` · `INITIAL_REAL_TOKEN_RESERVES` · `TOKEN_TOTAL_SUPPLY` · `TOKEN_DECIMALS` · `LAMPORTS_PER_SOL`
- ✅ `CurveState` (4 reserves + `complete`; `CurveState::INITIAL`) — mirrors a `curve_snapshots` document
- ✅ `FeeBps::new(protocol, creator)` — fee rates in bps (an input, never a constant); refuses a total > 10 000 · `FeeBps::ZERO` · `protocol()` · `creator()`
- ✅ `CurveState::buy_quote(sol_in, fees) -> BuyQuote` — exact-in buy: net/fees split, tokens out
  - ✅ `check_tradable` → `check_reserves` — complete / empty / inconsistent curve refused
  - ✅ `split_exact_in` — net = floor, fees = ceil, shave if the bill overshoots
    - ✅ `fee_ceil` — `ceil(amount × bps / 10 000)`
    - ✅ `mul_div_floor` — `floor(a × b / c)`, product in u128, checked
      - ✅ `to_u64` — back from u128 or `Overflow`
- ✅ `CurveState::sell_quote(tokens_in, fees) -> SellQuote` — gross SOL out, fees taken from it
  - → `check_tradable`, `mul_div_floor`, `fee_ceil`
- ✅ `CurveState::buy(sol_in, fees)` / `sell(tokens_in, fees)` → `(quote, next state)` — quote and transition born together from `self` (a quote can never be applied to another curve); `apply_buy` / `apply_sell` are private
- ✅ `CurveState::spot_price_lamports_per_token()` — the only f64 (display ratio)
- ✅ `CurveState::buy_slippage_bps(sol_in, fees)` — effective vs spot price, rounded UP, for the "0.5 SOL ≤ 5 %" filter (`FeeBps::ZERO` = pure curve impact)
  - → `buy_quote`
- ✅ `CurveState::progress_bps(initial_real_token_reserves)` — tokens sold / sellable tokens, 0..=10 000

## filters/ — eliminatory filters (spec § 6) + data freshness (spec § 5), pure decision
- ✅ `observation.rs`: `TokenObservation` (every measurement `Option<Measured<_>>`; `Default` = nothing measured; the last four fields — `volume_5m_lamports`, `trades_5m`, `distinct_sellers_5m`, `round_trip_share_bps` — are read by the score only, the filters ignore them) · `Measured<T>{value, observed_at}` + `Measured::fresh_at(now, max_age_secs) -> Result<&T, FreshnessError>` — THE freshness rule (limit included; future-dated refused), read by `fresh` and `usable` · `FreshnessError{Stale{age_secs}, InTheFuture}` (`thiserror`; `From<FreshnessError> for Absence` in score/report.rs) · `Authorities` · `Bps` (u32 alias) · `FULL_BPS` (`pub(crate)`, shared with `score/`)
- ✅ `config.rs`: `FilterConfig` (`Default` = spec thresholds) · `FilterConfig::validate(self)` → `ValidConfig` | `ConfigError{field, reason}` · `ConfigError{field, reason}` + `ConfigError::new(field, reason)` is shared with `score/` · `ValidConfig` (private field, `Deref<FilterConfig>`, `TryFrom<FilterConfig>`, `Default`) — the only config `evaluate` accepts (also checks the probe is priceable via `CurveState::buy_quote`, and that `max_slippage_bps` is above the fee floor `protocol + creator`)
- ✅ `report.rs`: `Status` (ordered best→worst: EligiblePaper < Watched < Quarantine < Rejected) · `Criterion` · `Reason` (+ `Reason::status()`) · `FilterReport{status, reasons}`
- ✅ `evaluate(obs, &ValidConfig, now) -> FilterReport` — runs EVERY check, status = worst reason
  - ✅ `check_age` · `check_curve` (depth + slippage, one freshness check) · `check_buyers` · `check_creator_share` · `check_early_buys` · `check_top_holders` · `check_creator_sells` · `check_authorities`
    - ✅ `fresh(measure, criterion, cfg, now)` — value if present and fresh (`Measured::fresh_at`), else `Missing` / `Stale` / `ObservedInTheFuture`
    - ✅ `at_most_bps` (share > 100 % → `OutOfRange`) → `judge_max` / `judge_min` — `AboveMaximum`/`BelowMinimum`, or `NearThreshold` inside the margin
    - → `curve.rs` `CurveState::buy_slippage_bps` (fees included)

## paper/ — paper trading simulation (spec § 11), pure, integers only, `now` is an input
- ✅ `config.rs`: `PaperConfig` (`position_lamports`, `latency_secs`, `take_profit_bps`, `stop_loss_bps`, `max_duration_secs`, `max_curve_age_secs`, `max_ingest_lag_secs`, `fees`; `Default` = 0.1 SOL, 5 s, +50 % / −25 %, 30 min, 60 s, 10 s, 100/50 bps) · `PaperConfig::validate(self)` → `ValidPaperConfig` | `ConfigError` (→ `filters`; latency ≥ 1, stop in 1..10 000, position buyable on `CurveState::INITIAL` and ≤ 30 SOL (`INITIAL_VIRTUAL_SOL_RESERVES`, otherwise never sellable), ingest lag ≤ curve age) · `ValidPaperConfig` (private field, `Deref`, `TryFrom`, `Default`)
- ✅ `outcome.rs`: `CurvePoint{at, state}` (a `curve_snapshots` doc) · `Fill{at, curve_at, sol_lamports, tokens, curve_lamports}` (SOL in/out of the curve) · `ExitReason` (TakeProfit / StopLoss / MaxDuration — API names) · `Leg` · `Unevaluable` (NoCurve / StaleCurve / CurveComplete / Unpriceable / UnsortedSnapshots) · `Mark` · `PaperOutcome` (Pending / Open{mark, pending_exit} / Closed{pnl_lamports} / Unevaluable{entry?})
- ✅ `simulate(points, signal_at, now, &ValidPaperConfig) -> PaperOutcome` — settled view: `now − max_ingest_lag_secs` (a late snapshot never changes a returned outcome); points after it filtered out wherever they sit (order checked on the known ones only); entry at signal + latency
  - ✅ `may_still_arrive` — a missing/stale curve at `t` is final only once `now ≥ t + max_curve_age_secs` (late ingestion): until then `Pending` / `Open{pending_exit}`
  - ✅ `buy_at` / `sell_at` → `curve_at` (latest snapshot ≤ instant, ≤ `max_curve_age_secs` old) → `curve.rs` `buy_quote` / `sell_quote` (sell via `sell_quote` below)
  - ✅ `watch` — snapshots after the entry: a snapshot replaced by a later one at the same `at` is skipped; value ≥ TP / ≤ SL, or deadline reached → decision (with the latest `Mark`)
    - ✅ `value_of` → `sell_quote` → `with_our_sol` (the entry's `curve_lamports` added back to `real_sol_reserves`: a dump is a stop loss, not `ExceedsRealReserves`) · TP/SL compared as `value × 10 000` vs `cost × bps` (u128, no rounding)
  - ✅ `close(Decision)` — exit at decision + latency, or `Open{pending_exit}` while it is after `now`
  - ✅ `priced_error` — `CurveComplete` is its own reason, other `CoreError` → `Unpriceable`

## score/ — opportunity score (spec § 8), pure decision, integers only
- ✅ `config.rs`: `Ramp{worst, best}` + `Ramp::grade(value) -> Bps` — linear scale 0..=10 000, both directions, clamped, never panics · `ScoreWeights{security, exit, activity, distribution}` (unsigned: no negative weight) + `of(pillar)` / `total()` · `ScoreConfig` (weights 35/15/30/20, `critical_cap_points` 40, one `Ramp` per factor) · `ScoreConfig::for_filters(&ValidConfig) -> Result<ValidScoreConfig, ConfigError>` (takes the config `evaluate` runs with; errors name the score field) — freshness, probe, fees and the limits a scale starts from are READ from the filter config actually used by `evaluate` (no drift), validated on the spot · every valid filter config gives `Ok`: `lower_is_better(limit, usual_best)` / `higher_is_better(limit, usual_best)` (private) shrink a scale to one step past a strict limit (limit 0 → `Ramp{1, 0}`) · slippage best end = fees + 100 bps · `derived_from(&FilterConfig)` (private, the unvalidated values) ; `Default` = `derived_from(&FilterConfig::default())` · `ScoreConfig::validate(self)` → `ValidScoreConfig` | `ConfigError` (→ `filters` `ConfigError`: weights sum 100, cap < 100, ramps with two different ends, share ramps ≤ 10 000, round-trip scale's worst ≤ `critical_round_trip_bps`, probe priceable via `CurveState::buy_quote`) · `ValidScoreConfig` (private field, `Deref`, `TryFrom`, `Default`)
- ✅ `report.rs`: `Pillar` · `Factor` (13, `Factor::pillar()`) · `Absence` (NotObserved / Stale / ObservedInTheFuture / Unusable) · `Outcome` (Graded / Missing) · `FactorScore` · `SubScore` / `SubScores` · `Positive` · `MissingData` · `Risk` (+ `level()`: Critical caps, Warning does not) · `Confidence{level, coverage_bps}` · `Score` · `NotScored` · `ScoreReport`
- ✅ `score(obs, &FilterReport, &ValidScoreConfig, now) -> ScoreReport` — only `EligiblePaper` / `Watched` are scored (else `NotScored` with the blocking reasons); total = `min(Σ pillars, cap)` when a critical risk is present
  - ✅ `grade_factor(factor, obs, cfg, now) -> Outcome` — one `match` over the 13 factors
    - ✅ `usable(measure, cfg, now)` — value if present and fresh (`Measured::fresh_at`), else an `Absence`
    - ✅ `share_grade` (share > 100 % → `Unusable`) · `slippage_grade` (→ `curve.rs` `buy_slippage_bps`) · `buy_pressure_grade` · `average_trade_grade` · `trades_per_buyer_grade` — ratios with a zero denominator → `Unusable`
  - ✅ `sub_score(pillar, factors, cfg)` — `floor(weight × Σ grades / (count × 10 000))`, missing = 0, one single floor (`pub(super)`, tested directly)
  - ✅ `risks_of(obs, filter, cfg, now)` — `ActiveAuthority` and `ArtificialVolume` (critical), then the filters' `NearThreshold` as `NearFilterLimit` (warning)
  - ✅ `positives_of` · `missing_of` · `confidence_of` (weighted share of graded factors → High / Medium / Low)

Tests: `curve.rs` (unit + proptest) · `filters/tests.rs` (spec § 16 fixtures + proptest) · `paper/tests.rs` (config, latency, freshness, look-ahead, exits, proptests: no free money on a flat curve, the future never changes the outcome, a snapshot arriving within the lag never changes it) · `score/tests.rs` (config, derived-scale refusals, single-floor pillar, scales, § 16 fixtures, missing data, proptests: bounded, monotone, missing ≤ data, critical ⇒ cap, gate) · `tests/curve_oracle.rs` (cross-check against `pump-rust-client`, dev-dependency).
