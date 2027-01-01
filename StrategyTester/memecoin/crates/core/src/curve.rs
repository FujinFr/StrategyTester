//! Pump.fun bonding-curve maths — pure functions, no I/O, no floats in the amounts.
//!
//! A Pump.fun token trades against a *constant-product* curve: `virtual_sol × virtual_tokens = k`.
//! The reserves are "virtual" because the curve starts with made-up reserves (30 SOL, 1.073 B
//! tokens) so the very first buyer already gets a sane price. The *real* reserves are what the
//! curve actually holds.
//!
//! ```text
//!            buy  (SOL in, tokens out)              sell (tokens in, SOL out)
//!   fees ◄── sol_in                           tokens_in ──► gross SOL ──► fees
//!   net SOL ──► curve ──► tokens_out                        net SOL ◄── gross − fees
//! ```
//!
//! Why the integer types matter:
//! - on-chain, every amount is a `u64` (lamports or token base units) → the API here is `u64`;
//! - `sol × tokens` is up to ~10^30, far beyond `u64::MAX` (≈ 1.8 × 10^19) → every product is
//!   computed in `u128` and brought back with a *checked* conversion;
//! - every operation is a `checked_*` call: on overflow we return `Err(Overflow)` rather than
//!   wrap around (release builds wrap silently, which would give a tiny, wrong price).
//!
//! Rounding mirrors the program so we never promise more than the chain would give:
//! tokens out and SOL out are rounded **down**, fees are rounded **up**.
//!
//! Fee rates are *inputs* ([`FeeBps`]), never constants: Pump.fun changed them in 2025 (dynamic
//! fees by market-cap tier), so the caller reads the current rate and passes it in.
//! This module only quotes; it never builds, signs or sends a transaction.

use crate::error::{CoreError, Result};

// ---------------------------------------------------------------------------------------------
// Constants of a freshly created curve (Pump.fun `Global` account defaults)
// ---------------------------------------------------------------------------------------------

/// Number of decimals of a Pump.fun token (1 token = 10^6 base units).
pub const TOKEN_DECIMALS: u32 = 6;
/// Lamports in one SOL.
pub const LAMPORTS_PER_SOL: u64 = 1_000_000_000;
/// Initial virtual SOL reserves: 30 SOL.
pub const INITIAL_VIRTUAL_SOL_RESERVES: u64 = 30_000_000_000;
/// Initial virtual token reserves: 1 073 000 000 tokens.
pub const INITIAL_VIRTUAL_TOKEN_RESERVES: u64 = 1_073_000_000_000_000;
/// Tokens really for sale on the curve: 793 100 000 tokens. The curve completes when they are gone.
pub const INITIAL_REAL_TOKEN_RESERVES: u64 = 793_100_000_000_000;
/// Total supply of a Pump.fun token: 1 000 000 000 tokens.
pub const TOKEN_TOTAL_SUPPLY: u64 = 1_000_000_000_000_000;

/// Base units in one whole token: `10^TOKEN_DECIMALS`.
const BASE_UNITS_PER_TOKEN: u128 = 1_000_000;

/// 100 % in basis points (one basis point = 1/10 000): the single definition of "10 000" for the
/// whole crate (the filters reuse it).
pub const FULL_BPS: u64 = 10_000;
/// The same, as the `u128` the intermediate products are computed in.
const BPS_DENOMINATOR: u128 = FULL_BPS as u128;

// ---------------------------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------------------------

/// The four reserves of a bonding curve plus its completion flag — what a `curve_snapshots`
/// document holds. All amounts are exact integers (lamports / token base units).
///
/// `Copy` is derived on purpose: the struct is just four `u64` and a `bool`, so passing it by value
/// is as cheap as passing a reference and spares the callers any lifetime thinking.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CurveState {
    /// Virtual SOL reserves, in lamports (the "x" of `x × y = k`).
    pub virtual_sol_reserves: u64,
    /// Virtual token reserves, in base units (the "y" of `x × y = k`).
    pub virtual_token_reserves: u64,
    /// SOL really held by the curve, in lamports.
    pub real_sol_reserves: u64,
    /// Tokens still for sale on the curve, in base units.
    pub real_token_reserves: u64,
    /// `true` once the curve has graduated: it no longer trades.
    pub complete: bool,
}

/// Fee rates of a curve trade, in basis points. Built through [`FeeBps::new`] so the sum can
/// never exceed 100 % (the fields are private to keep that guarantee).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FeeBps {
    protocol: u64,
    creator: u64,
}

/// Result of a buy: what the buyer receives and where the SOL goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BuyQuote {
    /// Tokens received, in base units.
    pub tokens_out: u64,
    /// SOL that enters the curve (after fees), in lamports.
    pub net_sol: u64,
    /// Protocol fee, in lamports.
    pub protocol_fee: u64,
    /// Creator fee, in lamports.
    pub creator_fee: u64,
}

/// Result of a sell: what leaves the curve and what the seller really receives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SellQuote {
    /// Tokens sold, in base units.
    pub tokens_in: u64,
    /// SOL that leaves the curve before fees, in lamports.
    pub gross_sol: u64,
    /// Protocol fee, in lamports.
    pub protocol_fee: u64,
    /// Creator fee, in lamports.
    pub creator_fee: u64,
    /// SOL received by the seller (`gross_sol` minus both fees), in lamports.
    pub net_sol: u64,
}

// ---------------------------------------------------------------------------------------------
// FeeBps
// ---------------------------------------------------------------------------------------------

impl FeeBps {
    /// No fee at all: gives the pure curve price (useful to measure the price impact alone).
    pub const ZERO: FeeBps = FeeBps {
        protocol: 0,
        creator: 0,
    };

    /// Builds a fee rate; refuses a total above 10 000 bps (100 %).
    pub fn new(protocol: u64, creator: u64) -> Result<Self> {
        // Summed in u128 so the check itself can never overflow.
        if u128::from(protocol) + u128::from(creator) > BPS_DENOMINATOR {
            return Err(CoreError::InvalidFeeRate);
        }
        Ok(Self { protocol, creator })
    }

    /// Protocol fee rate, in basis points.
    pub fn protocol(self) -> u64 {
        self.protocol
    }

    /// Creator fee rate, in basis points.
    pub fn creator(self) -> u64 {
        self.creator
    }

    /// Sum of both rates (≤ 10 000, proved by `new`); `checked_add` keeps "never panic" true
    /// even if a future change lets a `FeeBps` be built without `new`.
    fn total(self) -> Result<u64> {
        self.protocol
            .checked_add(self.creator)
            .ok_or(CoreError::Overflow)
    }
}

// ---------------------------------------------------------------------------------------------
// CurveState
// ---------------------------------------------------------------------------------------------

impl CurveState {
    /// State of a curve at creation, before any trade.
    pub const INITIAL: CurveState = CurveState {
        virtual_sol_reserves: INITIAL_VIRTUAL_SOL_RESERVES,
        virtual_token_reserves: INITIAL_VIRTUAL_TOKEN_RESERVES,
        real_sol_reserves: 0,
        real_token_reserves: INITIAL_REAL_TOKEN_RESERVES,
        complete: false,
    };

    /// Quotes a buy that spends exactly `sol_in` lamports (fees included in that amount).
    ///
    /// Same steps as the program's "exact quote in" buy:
    /// 1. `net = floor(sol_in × 10 000 / (10 000 + total_bps))` — the part that reaches the curve;
    /// 2. each fee = `ceil(net × bps / 10 000)`; if `net + fees` overshoots `sol_in` because of
    ///    the round-up, the excess is shaved off `net`;
    /// 3. tokens = `floor((net − 1) × virtual_tokens / (virtual_sol + net − 1))` — the program
    ///    prices one lamport less than it takes, always in the curve's favour.
    ///
    /// Errors: complete curve, empty reserves, zero amount, amount eaten by fees,
    /// more tokens than the curve still holds.
    ///
    /// **Deliberately stricter than the SDK**: when the budget would buy more than
    /// `real_token_reserves`, the program fills partially (and the SDK follows: with 1 token left and
    /// 4 lamports, it answers 1 token and debits less than 4 lamports). We refuse with `ExceedsRealReserves`
    /// instead of guessing the fill — "no invented price". Frozen in `tests/curve_oracle.rs`.
    pub fn buy_quote(&self, sol_in: u64, fees: FeeBps) -> Result<BuyQuote> {
        self.check_tradable()?;
        if sol_in == 0 {
            return Err(CoreError::ZeroAmount);
        }

        let (net_sol, protocol_fee, creator_fee) = split_exact_in(sol_in, fees)?;

        // `net_sol >= 1` is guaranteed by `split_exact_in`, so this subtraction cannot underflow;
        // we still use `checked_sub` so the proof does not rest on a comment.
        let priced_sol = net_sol.checked_sub(1).ok_or(CoreError::AmountTooSmall)?;
        let new_virtual_sol = self
            .virtual_sol_reserves
            .checked_add(priced_sol)
            .ok_or(CoreError::Overflow)?;
        let tokens_out = mul_div_floor(priced_sol, self.virtual_token_reserves, new_virtual_sol)?;

        if tokens_out == 0 {
            return Err(CoreError::AmountTooSmall);
        }
        if tokens_out > self.real_token_reserves {
            return Err(CoreError::ExceedsRealReserves);
        }
        Ok(BuyQuote {
            tokens_out,
            net_sol,
            protocol_fee,
            creator_fee,
        })
    }

    /// Quotes a sale of exactly `tokens_in` base units.
    ///
    /// `gross = floor(tokens_in × virtual_sol / (virtual_tokens + tokens_in))`, then each fee is
    /// `ceil(gross × bps / 10 000)` and is taken from the SOL the seller would receive.
    ///
    /// Errors: complete curve, empty reserves, zero amount, fees ≥ output,
    /// more SOL than the curve really holds.
    ///
    /// **Deliberately stricter than the SDK**: a sale whose gross output exceeds
    /// `real_sol_reserves` is refused (`ExceedsRealReserves`); the SDK does not check it and
    /// returns an amount the curve could not pay. Frozen in `tests/curve_oracle.rs`.
    pub fn sell_quote(&self, tokens_in: u64, fees: FeeBps) -> Result<SellQuote> {
        self.check_tradable()?;
        if tokens_in == 0 {
            return Err(CoreError::ZeroAmount);
        }

        let new_virtual_tokens = self
            .virtual_token_reserves
            .checked_add(tokens_in)
            .ok_or(CoreError::Overflow)?;
        let gross_sol = mul_div_floor(tokens_in, self.virtual_sol_reserves, new_virtual_tokens)?;
        if gross_sol > self.real_sol_reserves {
            return Err(CoreError::ExceedsRealReserves);
        }

        let protocol_fee = fee_ceil(gross_sol, fees.protocol())?;
        let creator_fee = fee_ceil(gross_sol, fees.creator())?;
        let total_fee = protocol_fee
            .checked_add(creator_fee)
            .ok_or(CoreError::Overflow)?;
        let net_sol = gross_sol
            .checked_sub(total_fee)
            .filter(|net| *net > 0)
            .ok_or(CoreError::AmountTooSmall)?;

        Ok(SellQuote {
            tokens_in,
            gross_sol,
            protocol_fee,
            creator_fee,
            net_sol,
        })
    }

    /// Buys for exactly `sol_in` lamports: the quote **and** the curve after the trade, computed
    /// together from `self`, so they can never disagree.
    ///
    /// (A quote alone, applied by the caller to some other curve state, would silently corrupt the
    /// reserves: a quote made on a fresh curve is worth far more tokens than the same SOL on a
    /// curve that already took 60 SOL. That mistake is no longer expressible: the transition
    /// functions are private and only ever receive the quote made on this very state.)
    ///
    /// Only the SOL that reaches the curve moves the reserves; fees leave to other accounts.
    /// Selling out the last tokens flips `complete`, as the program does.
    pub fn buy(&self, sol_in: u64, fees: FeeBps) -> Result<(BuyQuote, CurveState)> {
        let quote = self.buy_quote(sol_in, fees)?;
        let next = self.apply_buy(&quote)?;
        Ok((quote, next))
    }

    /// Sells exactly `tokens_in` base units: the quote and the curve after the sale, together
    /// (see [`CurveState::buy`] for why). The gross SOL leaves the reserves — fees come out of
    /// it, they never touch the curve — and the tokens come back.
    pub fn sell(&self, tokens_in: u64, fees: FeeBps) -> Result<(SellQuote, CurveState)> {
        let quote = self.sell_quote(tokens_in, fees)?;
        let next = self.apply_sell(&quote)?;
        Ok((quote, next))
    }

    /// Applies a buy quote **made on `self`** (private: see [`CurveState::buy`]).
    fn apply_buy(&self, quote: &BuyQuote) -> Result<CurveState> {
        self.check_tradable()?;
        let real_token_reserves = self
            .real_token_reserves
            .checked_sub(quote.tokens_out)
            .ok_or(CoreError::InconsistentState)?;
        Ok(CurveState {
            virtual_sol_reserves: self
                .virtual_sol_reserves
                .checked_add(quote.net_sol)
                .ok_or(CoreError::Overflow)?,
            virtual_token_reserves: self
                .virtual_token_reserves
                .checked_sub(quote.tokens_out)
                .ok_or(CoreError::InconsistentState)?,
            real_sol_reserves: self
                .real_sol_reserves
                .checked_add(quote.net_sol)
                .ok_or(CoreError::Overflow)?,
            real_token_reserves,
            complete: real_token_reserves == 0,
        })
    }

    /// Applies a sell quote **made on `self`** (private: see [`CurveState::buy`]).
    fn apply_sell(&self, quote: &SellQuote) -> Result<CurveState> {
        self.check_tradable()?;
        Ok(CurveState {
            virtual_sol_reserves: self
                .virtual_sol_reserves
                .checked_sub(quote.gross_sol)
                .ok_or(CoreError::InconsistentState)?,
            virtual_token_reserves: self
                .virtual_token_reserves
                .checked_add(quote.tokens_in)
                .ok_or(CoreError::Overflow)?,
            real_sol_reserves: self
                .real_sol_reserves
                .checked_sub(quote.gross_sol)
                .ok_or(CoreError::InconsistentState)?,
            real_token_reserves: self
                .real_token_reserves
                .checked_add(quote.tokens_in)
                .ok_or(CoreError::Overflow)?,
            complete: false,
        })
    }

    /// Spot price: lamports per **whole** token (10^6 base units), `virtual_sol / virtual_tokens`.
    ///
    /// This is the only `f64` of the module: a ratio meant for display and charts, never fed
    /// back into an amount. For money, use the quotes above.
    pub fn spot_price_lamports_per_token(&self) -> Result<f64> {
        self.check_reserves()?;
        let numerator = u128::from(self.virtual_sol_reserves)
            .checked_mul(BASE_UNITS_PER_TOKEN)
            .ok_or(CoreError::Overflow)?;
        Ok(numerator as f64 / self.virtual_token_reserves as f64)
    }

    /// How much the spot price moved from `self` to `later`, in basis points: 10 000 = doubled,
    /// −5 000 = halved. Before any fee, and rounded towards −∞: never better than the truth.
    pub fn price_change_bps(&self, later: &CurveState) -> Result<i64> {
        if self.virtual_token_reserves == 0 || later.virtual_sol_reserves == 0 {
            return Err(CoreError::EmptyReserves);
        }
        // (sol_later / tokens_later) / (sol / tokens) = (sol_later × tokens) / (tokens_later × sol)
        let base = u128::from(self.virtual_sol_reserves)
            .checked_mul(u128::from(later.virtual_token_reserves))
            .ok_or(CoreError::Overflow)?;
        let ratio_bps = u128::from(later.virtual_sol_reserves)
            .checked_mul(u128::from(self.virtual_token_reserves))
            .and_then(|product| product.checked_mul(BPS_DENOMINATOR))
            .ok_or(CoreError::Overflow)?
            .checked_div(base)
            .ok_or(CoreError::EmptyReserves)?;
        let ratio_bps = i64::try_from(ratio_bps).map_err(|_| CoreError::Overflow)?;
        Ok(ratio_bps - FULL_BPS as i64)
    }

    /// Slippage (price impact) of a buy of `sol_in` lamports, in basis points: how much more each
    /// token costs on average than the spot price (`effective_price / spot_price − 1`).
    /// Rounded **up**: the result feeds a rejection filter, so it must never under-report
    /// (500.1 bps reads as 501, not 500) — the same prudence as the fees.
    ///
    /// Fees are part of the cost, so with real fee rates the result includes them; pass
    /// [`FeeBps::ZERO`] to isolate the pure price impact of the curve.
    /// Example: a result of `500` means 5 % worse than spot — the project's filter for 0.5 SOL.
    pub fn buy_slippage_bps(&self, sol_in: u64, fees: FeeBps) -> Result<u64> {
        let quote = self.buy_quote(sol_in, fees)?;
        // effective price = sol_in / tokens_out ; spot price = virtual_sol / virtual_tokens
        // ratio = effective / spot = (sol_in × virtual_tokens) / (tokens_out × virtual_sol)
        let numerator = u128::from(sol_in)
            .checked_mul(u128::from(self.virtual_token_reserves))
            .ok_or(CoreError::Overflow)?;
        let denominator = u128::from(quote.tokens_out)
            .checked_mul(u128::from(self.virtual_sol_reserves))
            .ok_or(CoreError::Overflow)?;
        // numerator ≥ denominator always holds (the curve never sells below spot); the checked
        // subtraction turns any surprise into an error instead of a bogus negative slippage.
        let excess = numerator
            .checked_sub(denominator)
            .ok_or(CoreError::Overflow)?;
        if denominator == 0 {
            return Err(CoreError::EmptyReserves); // `div_ceil` would panic on 0
        }
        let bps = excess
            .checked_mul(BPS_DENOMINATOR)
            .ok_or(CoreError::Overflow)?
            .div_ceil(denominator);
        to_u64(bps)
    }

    /// Progress of the curve towards completion, in basis points (0 = nothing sold,
    /// 10 000 = all sellable tokens sold). Computed on tokens sold, not on SOL.
    ///
    /// `initial_real_token_reserves` is a parameter, not the constant, because Pump.fun may
    /// change it: pass [`INITIAL_REAL_TOKEN_RESERVES`] unless the `Global` account says otherwise.
    pub fn progress_bps(&self, initial_real_token_reserves: u64) -> Result<u64> {
        // A zero baseline is not a measure of anything: refuse it before any division.
        if initial_real_token_reserves == 0 {
            return Err(CoreError::InconsistentState);
        }
        if self.complete {
            return Ok(FULL_BPS);
        }
        let sold = initial_real_token_reserves
            .checked_sub(self.real_token_reserves)
            .ok_or(CoreError::InconsistentState)?;
        mul_div_floor(sold, FULL_BPS, initial_real_token_reserves)
    }

    /// Refuses a curve that cannot be priced: complete, or with impossible reserves.
    pub(crate) fn check_tradable(&self) -> Result<()> {
        if self.complete {
            return Err(CoreError::CurveComplete);
        }
        self.check_reserves()
    }

    /// Both virtual reserves must be positive (they are divisors), and the curve cannot hold
    /// more real reserves than virtual ones (tokens or SOL).
    fn check_reserves(&self) -> Result<()> {
        if self.virtual_sol_reserves == 0 || self.virtual_token_reserves == 0 {
            return Err(CoreError::EmptyReserves);
        }
        if self.real_token_reserves > self.virtual_token_reserves {
            return Err(CoreError::InconsistentState);
        }
        // On Pump.fun `virtual_sol = 30 SOL + real_sol`: real SOL above the virtual SOL is as
        // corrupt as real tokens above the virtual ones.
        if self.real_sol_reserves > self.virtual_sol_reserves {
            return Err(CoreError::InconsistentState);
        }
        Ok(())
    }
}

// ---------------------------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------------------------

/// Splits the SOL a buyer spends into `(net_sol, protocol_fee, creator_fee)`, as the program does.
/// Everything fits a `u64`: the net is never above `sol_in`.
fn split_exact_in(sol_in: u64, fees: FeeBps) -> Result<(u64, u64, u64)> {
    let divisor = FULL_BPS
        .checked_add(fees.total()?)
        .ok_or(CoreError::Overflow)?;
    let net_sol = mul_div_floor(sol_in, FULL_BPS, divisor)?;
    if net_sol == 0 {
        return Err(CoreError::AmountTooSmall);
    }

    // Fees are computed on the net *before* shaving, like the program.
    let protocol_fee = fee_ceil(net_sol, fees.protocol())?;
    let creator_fee = fee_ceil(net_sol, fees.creator())?;

    // Rounding fees up can make the bill exceed what the buyer sends: shave the net.
    let cost = net_sol
        .checked_add(protocol_fee)
        .and_then(|c| c.checked_add(creator_fee))
        .ok_or(CoreError::Overflow)?;
    let net_sol = match cost.checked_sub(sol_in) {
        Some(excess) if excess > 0 => net_sol
            .checked_sub(excess)
            .filter(|n| *n > 0)
            .ok_or(CoreError::AmountTooSmall)?,
        _ => net_sol,
    };
    Ok((net_sol, protocol_fee, creator_fee))
}

/// `ceil(amount × bps / 10 000)`, in `u128` then back to `u64`. A fee is rounded up so the
/// quote never undercharges.
fn fee_ceil(amount: u64, bps: u64) -> Result<u64> {
    let product = u128::from(amount)
        .checked_mul(u128::from(bps))
        .ok_or(CoreError::Overflow)?;
    // `div_ceil` rounds up and, unlike `(a + b - 1) / b`, cannot overflow on the addition.
    to_u64(product.div_ceil(BPS_DENOMINATOR))
}

/// `floor(a × b / c)` with `u64` in and out, the product computed in `u128`.
/// `checked_div` returns `None` when `c == 0`: a zero divisor here is always an empty reserve.
fn mul_div_floor(a: u64, b: u64, c: u64) -> Result<u64> {
    let quotient = u128::from(a)
        .checked_mul(u128::from(b))
        .ok_or(CoreError::Overflow)?
        .checked_div(u128::from(c))
        .ok_or(CoreError::EmptyReserves)?;
    to_u64(quotient)
}

/// Brings a `u128` intermediate back to the `u64` of the public API, or `Overflow`.
fn to_u64(value: u128) -> Result<u64> {
    u64::try_from(value).map_err(|_| CoreError::Overflow)
}

// ---------------------------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn priced(virtual_sol_reserves: u64, virtual_token_reserves: u64) -> CurveState {
        CurveState {
            virtual_sol_reserves,
            virtual_token_reserves,
            real_sol_reserves: 0,
            real_token_reserves: 0,
            complete: false,
        }
    }

    #[test]
    fn a_price_change_is_signed_and_rounded_down() {
        let start = priced(30_000_000_000, INITIAL_VIRTUAL_TOKEN_RESERVES);
        let moved = |sol, tokens| start.price_change_bps(&priced(sol, tokens));
        assert_eq!(moved(30_000_000_000, INITIAL_VIRTUAL_TOKEN_RESERVES), Ok(0));
        // the curve itself: twice the SOL, half the tokens, four times the price
        let half = INITIAL_VIRTUAL_TOKEN_RESERVES / 2;
        assert_eq!(moved(60_000_000_000, half), Ok(30_000));
        assert_eq!(
            moved(15_000_000_000, INITIAL_VIRTUAL_TOKEN_RESERVES),
            Ok(-5_000)
        );
        // one lamport less is a loss, however small
        assert_eq!(
            moved(29_999_999_999, INITIAL_VIRTUAL_TOKEN_RESERVES),
            Ok(-1)
        );
    }

    #[test]
    fn a_price_change_is_never_invented() {
        let start = priced(30, 100);
        for (from, to) in [
            (start, priced(30, 0)),
            (priced(0, 100), start),
            (priced(1, u64::MAX), priced(u64::MAX, 1)),
        ] {
            assert!(from.price_change_bps(&to).is_err(), "{from:?} {to:?}");
        }
        // no price at the start is an empty reserve too, not a fall of 100 %
        assert!(priced(30, 0).price_change_bps(&start).is_err());
    }

    /// Protocol 100 bps + creator 50 bps: the rates used by the SDK's own fixtures.
    fn fees() -> FeeBps {
        FeeBps::new(100, 50).unwrap()
    }

    // The expected numbers below were computed OUTSIDE Rust, with Python big integers
    // (no overflow possible there), applying the formulas documented on `buy_quote`/`sell_quote`.

    #[test]
    fn buy_1_sol_on_a_fresh_curve() {
        let quote = CurveState::INITIAL
            .buy_quote(1_000_000_000, fees())
            .unwrap();
        assert_eq!(
            quote,
            BuyQuote {
                tokens_out: 34_117_646_995_895,
                net_sol: 985_221_674,
                protocol_fee: 9_852_217,
                creator_fee: 4_926_109,
            }
        );
    }

    #[test]
    fn buy_without_fees_sends_everything_to_the_curve() {
        let quote = CurveState::INITIAL
            .buy_quote(500_000_000, FeeBps::ZERO)
            .unwrap();
        assert_eq!(quote.tokens_out, 17_590_163_899_822);
        assert_eq!(quote.net_sol, 500_000_000);
        assert_eq!((quote.protocol_fee, quote.creator_fee), (0, 0));
    }

    #[test]
    fn buy_never_spends_more_than_the_budget_even_when_fees_round_up() {
        // 7 lamports: floor gives net 6, fees round up to 1 + 1, the bill (8) exceeds 7 → net shaved to 5.
        let quote = CurveState::INITIAL.buy_quote(7, fees()).unwrap();
        assert_eq!(
            (
                quote.net_sol,
                quote.protocol_fee,
                quote.creator_fee,
                quote.tokens_out
            ),
            (5, 1, 1, 143_066)
        );
        assert!(quote.net_sol + quote.protocol_fee + quote.creator_fee <= 7);
    }

    #[test]
    fn buy_too_small_to_cover_fees_is_refused() {
        // 3 lamports: net shaved down to 1, and 1 − 1 = 0 lamport is actually priced → 0 tokens.
        assert_eq!(
            CurveState::INITIAL.buy_quote(3, fees()),
            Err(CoreError::AmountTooSmall)
        );
    }

    #[test]
    fn sell_on_a_fresh_curve_pays_gross_minus_fees() {
        // `real_sol_reserves` is 0 on a fresh curve, so give it some SOL first.
        let state = CurveState {
            real_sol_reserves: 5_000_000_000,
            ..CurveState::INITIAL
        };
        let quote = state.sell_quote(1_000_000_000_000, fees()).unwrap();
        assert_eq!(
            quote,
            SellQuote {
                tokens_in: 1_000_000_000_000,
                gross_sol: 27_932_960,
                protocol_fee: 279_330,
                creator_fee: 139_665,
                net_sol: 27_513_965,
            }
        );
    }

    #[test]
    fn spot_price_of_a_fresh_curve() {
        // 30e9 lamports × 10^6 / 1.073e15 base units = 27.9589… lamports per whole token.
        let price = CurveState::INITIAL.spot_price_lamports_per_token().unwrap();
        assert!((price - 27.958_993_476_234_856).abs() < 1e-9);
    }

    #[test]
    fn slippage_of_a_half_sol_buy() {
        // Pure curve impact 1.66 % (166.x → 167 bps, rounded up); with 150 bps of fees 3.16 %
        // (317 bps): both under the project's 5 % filter on a fresh curve.
        let half_sol = 500_000_000;
        assert_eq!(
            CurveState::INITIAL.buy_slippage_bps(half_sol, FeeBps::ZERO),
            Ok(167)
        );
        assert_eq!(
            CurveState::INITIAL.buy_slippage_bps(half_sol, fees()),
            Ok(317)
        );
    }

    #[test]
    fn progress_follows_the_tokens_sold() {
        assert_eq!(
            CurveState::INITIAL.progress_bps(INITIAL_REAL_TOKEN_RESERVES),
            Ok(0)
        );
        let (_, after) = CurveState::INITIAL.buy(1_000_000_000, fees()).unwrap();
        assert_eq!(after.progress_bps(INITIAL_REAL_TOKEN_RESERVES), Ok(430));
        let done = CurveState {
            complete: true,
            ..after
        };
        assert_eq!(done.progress_bps(INITIAL_REAL_TOKEN_RESERVES), Ok(10_000));
    }

    #[test]
    fn buying_every_token_completes_the_curve() {
        // The SDK's own test: the whole 793.1 M tokens cost 85 005 359 057 lamports of net SOL.
        // A budget of 100 SOL buys more than the curve holds, which we refuse instead of guessing.
        assert_eq!(
            CurveState::INITIAL.buy_quote(100_000_000_000, fees()),
            Err(CoreError::ExceedsRealReserves)
        );
        // Leave the curve exactly the tokens a 1 SOL buy gives: buying them sells it out.
        let tokens = CurveState::INITIAL
            .buy_quote(1_000_000_000, FeeBps::ZERO)
            .unwrap()
            .tokens_out;
        let last_tokens = CurveState {
            real_token_reserves: tokens,
            ..CurveState::INITIAL
        };
        let (quote, after) = last_tokens.buy(1_000_000_000, FeeBps::ZERO).unwrap();
        assert_eq!(quote.tokens_out, tokens);
        assert_eq!(after.real_token_reserves, 0);
        assert!(after.complete, "selling the last token completes the curve");
    }

    #[test]
    fn a_complete_curve_refuses_every_quote() {
        let done = CurveState {
            complete: true,
            ..CurveState::INITIAL
        };
        assert_eq!(
            done.buy_quote(1_000_000, fees()),
            Err(CoreError::CurveComplete)
        );
        assert_eq!(
            done.sell_quote(1_000_000, fees()),
            Err(CoreError::CurveComplete)
        );
    }

    #[test]
    fn empty_reserves_are_refused() {
        for broken in [
            CurveState {
                virtual_sol_reserves: 0,
                ..CurveState::INITIAL
            },
            CurveState {
                virtual_token_reserves: 0,
                ..CurveState::INITIAL
            },
        ] {
            assert_eq!(
                broken.buy_quote(1_000_000, fees()),
                Err(CoreError::EmptyReserves)
            );
            assert_eq!(
                broken.sell_quote(1_000_000, fees()),
                Err(CoreError::EmptyReserves)
            );
            assert!(broken.spot_price_lamports_per_token().is_err());
        }
    }

    #[test]
    fn more_real_tokens_than_virtual_ones_is_inconsistent() {
        let broken = CurveState {
            real_token_reserves: u64::MAX,
            ..CurveState::INITIAL
        };
        assert_eq!(
            broken.buy_quote(1_000_000, fees()),
            Err(CoreError::InconsistentState)
        );
        assert_eq!(
            broken.sell_quote(1_000_000, fees()),
            Err(CoreError::InconsistentState)
        );
        // Progress against a baseline smaller than what is left is inconsistent too.
        assert_eq!(
            CurveState::INITIAL.progress_bps(1_000),
            Err(CoreError::InconsistentState)
        );
        // A zero baseline cannot hold the tokens left either: same verdict, never a division.
        assert_eq!(
            CurveState::INITIAL.progress_bps(0),
            Err(CoreError::InconsistentState)
        );
    }

    #[test]
    fn sell_moves_every_reserve_by_the_right_amount() {
        let state = CurveState {
            real_sol_reserves: 5_000_000_000,
            ..CurveState::INITIAL
        };
        let tokens_in = 1_000_000_000_000;
        let (quote, after) = state.sell(tokens_in, fees()).unwrap();
        assert_eq!(quote.gross_sol, 27_932_960);
        assert_eq!(
            after,
            CurveState {
                virtual_sol_reserves: 30_000_000_000 - 27_932_960,
                virtual_token_reserves: 1_073_000_000_000_000 + tokens_in,
                real_sol_reserves: 5_000_000_000 - 27_932_960,
                real_token_reserves: 793_100_000_000_000 + tokens_in,
                complete: false,
            }
        );
    }

    #[test]
    fn trading_on_a_complete_curve_is_refused() {
        let (buy, after_buy) = CurveState::INITIAL.buy(1_000_000_000, fees()).unwrap();
        let done = CurveState {
            complete: true,
            ..after_buy
        };
        assert_eq!(
            done.buy(1_000_000_000, fees()),
            Err(CoreError::CurveComplete)
        );
        assert_eq!(
            done.sell(buy.tokens_out, fees()),
            Err(CoreError::CurveComplete)
        );
    }

    #[test]
    fn zero_amounts_are_refused() {
        assert_eq!(
            CurveState::INITIAL.buy_quote(0, fees()),
            Err(CoreError::ZeroAmount)
        );
        assert_eq!(
            CurveState::INITIAL.sell_quote(0, fees()),
            Err(CoreError::ZeroAmount)
        );
    }

    #[test]
    fn extreme_amounts_return_overflow_and_never_panic() {
        assert_eq!(
            CurveState::INITIAL.sell_quote(u64::MAX, fees()),
            // virtual tokens + u64::MAX does not fit a u64
            Err(CoreError::Overflow)
        );
        let huge = CurveState {
            virtual_sol_reserves: u64::MAX,
            virtual_token_reserves: u64::MAX,
            real_sol_reserves: u64::MAX,
            real_token_reserves: u64::MAX,
            complete: false,
        };
        // u64::MAX + u64::MAX does not fit a u64 → Overflow, not a wrap-around.
        assert_eq!(
            huge.buy_quote(u64::MAX, FeeBps::ZERO),
            Err(CoreError::Overflow)
        );
        assert_eq!(
            huge.sell_quote(u64::MAX, FeeBps::ZERO),
            Err(CoreError::Overflow)
        );
        assert_eq!(huge.buy_quote(u64::MAX, fees()), Err(CoreError::Overflow));
        assert!(huge.buy_slippage_bps(u64::MAX, fees()).is_err());
    }

    #[test]
    fn fee_rates_above_one_hundred_percent_are_refused() {
        assert_eq!(FeeBps::new(10_001, 0), Err(CoreError::InvalidFeeRate));
        assert_eq!(FeeBps::new(9_000, 1_001), Err(CoreError::InvalidFeeRate));
        assert_eq!(FeeBps::new(u64::MAX, 1), Err(CoreError::InvalidFeeRate));
        assert!(FeeBps::new(9_000, 1_000).is_ok());
    }

    #[test]
    fn buying_more_gives_more_tokens() {
        let mut previous = 0;
        for sol in (1..=200).map(|n| n * 50_000_000) {
            let tokens = CurveState::INITIAL
                .buy_quote(sol, fees())
                .unwrap()
                .tokens_out;
            assert!(tokens >= previous, "monotonicity broken at {sol} lamports");
            previous = tokens;
        }
    }

    #[test]
    fn round_trip_buy_then_sell_never_creates_sol() {
        let state = CurveState::INITIAL;
        let (buy, after) = state.buy(1_000_000_000, fees()).unwrap();
        let sell = after.sell_quote(buy.tokens_out, fees()).unwrap();
        assert_eq!(sell.tokens_in, buy.tokens_out);
        // Fixed expectation (Python): selling back gives 970 443 347 of the 1 000 000 000 spent.
        assert_eq!(sell.net_sol, 970_443_347);
        assert!(sell.net_sol < 1_000_000_000);
    }

    #[test]
    fn the_new_state_comes_from_the_quote_made_on_that_very_curve() {
        // The review's scenario: the same 1 SOL is worth ~9x fewer tokens on a curve that already
        // took 60 SOL. `buy` prices on `self`, so it cannot carry the fresh-curve quote over.
        let (_, late_curve) = CurveState::INITIAL.buy(60_000_000_000, fees()).unwrap();
        let (fresh_quote, _) = CurveState::INITIAL.buy(1_000_000_000, fees()).unwrap();
        let (late_quote, after) = late_curve.buy(1_000_000_000, fees()).unwrap();
        assert!(late_quote.tokens_out * 5 < fresh_quote.tokens_out);
        assert_eq!(
            late_quote,
            late_curve.buy_quote(1_000_000_000, fees()).unwrap()
        );
        assert_eq!(
            after.virtual_token_reserves,
            late_curve.virtual_token_reserves - late_quote.tokens_out
        );
        assert_eq!(
            after.virtual_sol_reserves,
            late_curve.virtual_sol_reserves + late_quote.net_sol
        );
    }

    #[test]
    fn real_sol_above_virtual_sol_is_inconsistent() {
        let broken = CurveState {
            real_sol_reserves: INITIAL_VIRTUAL_SOL_RESERVES + 1,
            ..CurveState::INITIAL
        };
        assert_eq!(
            broken.buy_quote(1_000_000, fees()),
            Err(CoreError::InconsistentState)
        );
        let corrupt = CurveState {
            real_sol_reserves: u64::MAX,
            ..CurveState::INITIAL
        };
        assert_eq!(
            corrupt.sell_quote(1_000_000_000, fees()),
            Err(CoreError::InconsistentState)
        );
    }

    #[test]
    fn a_zero_baseline_is_inconsistent_even_when_nothing_is_left() {
        let sold_out_but_not_complete = CurveState {
            real_token_reserves: 0,
            ..CurveState::INITIAL
        };
        assert_eq!(
            sold_out_but_not_complete.progress_bps(0),
            Err(CoreError::InconsistentState)
        );
    }

    proptest! {
        // proptest draws hundreds of random inputs and shrinks any failure to a minimal case.

        /// Whatever the amount, a buy followed by a sale of the same tokens returns less SOL than
        /// was paid: fees and rounding never mint money.
        #[test]
        fn prop_round_trip_never_profits(
            sol_in in 1_000_u64..=60_000_000_000,
            protocol in 0_u64..=500,
            creator in 0_u64..=500,
        ) {
            let fees = FeeBps::new(protocol, creator).unwrap();
            let state = CurveState::INITIAL;
            if let Ok((buy, after)) = state.buy(sol_in, fees)
                && let Ok(sell) = after.sell_quote(buy.tokens_out, fees)
            {
                prop_assert!(sell.net_sol <= sol_in);
            }
        }

        /// More SOL in never gives fewer tokens (same fees, same curve).
        #[test]
        fn prop_buy_is_monotonic(a in 1_000_u64..=40_000_000_000, extra in 0_u64..=20_000_000_000) {
            let state = CurveState::INITIAL;
            let small = state.buy_quote(a, fees());
            let big = state.buy_quote(a + extra, fees());
            if let (Ok(small), Ok(big)) = (small, big) {
                prop_assert!(big.tokens_out >= small.tokens_out);
            }
        }

        /// A buy never spends more than its budget, and the constant product `x × y` never drops.
        #[test]
        fn prop_buy_respects_budget_and_product(sol_in in 1_000_u64..=60_000_000_000) {
            let state = CurveState::INITIAL;
            if let Ok((buy, after)) = state.buy(sol_in, fees()) {
                prop_assert!(buy.net_sol + buy.protocol_fee + buy.creator_fee <= sol_in);
                let before = u128::from(state.virtual_sol_reserves) * u128::from(state.virtual_token_reserves);
                let now = u128::from(after.virtual_sol_reserves) * u128::from(after.virtual_token_reserves);
                prop_assert!(now >= before);
            }
        }

        /// No input, however absurd, ever panics: the result is `Ok` or a typed `Err`.
        /// Amounts are drawn log-uniformly (any bit length) and the state is usually valid, so the
        /// deep paths (shave, state transitions, slippage) are really reached.
        #[test]
        fn prop_arbitrary_inputs_never_panic(
            vsol in 0_u64..=u64::MAX, vtok in 1_u64..=u64::MAX,
            rsol in 0_u64..=u64::MAX, rtok_seed in any::<u64>(),
            complete in prop::bool::weighted(0.1),
            bits in 0_u32..64, amount_seed in any::<u64>(),
            protocol in 0_u64..=10_000, creator in 0_u64..=10_000,
        ) {
            let amount = amount_seed >> (63 - bits);
            let state = CurveState {
                virtual_sol_reserves: vsol,
                virtual_token_reserves: vtok,
                real_sol_reserves: rsol,
                real_token_reserves: rtok_seed % vtok,
                complete,
            };
            if let Ok(fees) = FeeBps::new(protocol, creator) {
                let _ = state.buy(amount, fees);
                let _ = state.sell(amount, fees);
                let _ = state.buy_slippage_bps(amount, fees);
            }
            let _ = state.spot_price_lamports_per_token();
            let _ = state.progress_bps(amount);
        }

        /// A sale moves the reserves by exactly the quoted amounts and never lowers `x × y`.
        #[test]
        fn prop_sell_transition_keeps_the_product(
            tokens_in in 1_000_u64..=700_000_000_000_000,
            protocol in 0_u64..=500,
        ) {
            let fees = FeeBps::new(protocol, 50).unwrap();
            // A curve that already took 60 SOL, so it holds SOL to pay sellers with.
            let state = CurveState::INITIAL;
            let (_, state) = state.buy(60_000_000_000, fees).unwrap();
            if let Ok((_, after)) = state.sell(tokens_in, fees) {
                prop_assert_eq!(after.virtual_token_reserves, state.virtual_token_reserves + tokens_in);
                prop_assert_eq!(after.real_token_reserves, state.real_token_reserves + tokens_in);
                prop_assert!(after.complete == state.complete);
                let before = u128::from(state.virtual_sol_reserves) * u128::from(state.virtual_token_reserves);
                let now = u128::from(after.virtual_sol_reserves) * u128::from(after.virtual_token_reserves);
                prop_assert!(now >= before);
            }
        }
    }
}
