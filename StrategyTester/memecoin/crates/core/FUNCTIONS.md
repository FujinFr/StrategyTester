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

Tests: `curve.rs` (unit + proptest) · `tests/curve_oracle.rs` (cross-check against `pump-rust-client`, dev-dependency).
