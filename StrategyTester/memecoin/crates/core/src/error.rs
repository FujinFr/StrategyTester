//! Errors of the pure core.
//!
//! One enum for the whole crate: every fallible function returns `Result<T, CoreError>`
//! (see the `Result` alias at the bottom). The worker and the API only ever see this type,
//! so they can match on a precise cause instead of parsing a message.

use thiserror::Error;

/// Why a pure computation refused to give an answer.
///
/// `thiserror` writes the boilerplate for us: `#[derive(Error)]` implements
/// `std::error::Error`, and each `#[error("...")]` becomes the `Display` text.
///
/// The derived traits are cheap and useful:
/// - `Debug`: required by `Error`, and what `unwrap()` / test failures print;
/// - `Clone` + `Copy`: the enum carries no data, so copying it is free and callers never
///   have to think about ownership of an error;
/// - `PartialEq` + `Eq`: lets the tests write `assert_eq!(result, Err(CoreError::Overflow))`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum CoreError {
    /// A `u64`/`u128` operation went out of range. We never let it wrap or panic: in release
    /// builds Rust wraps silently on overflow, which would turn a huge number into a small
    /// (and wrong) price. Every arithmetic step is a `checked_*` call mapped to this variant.
    #[error("arithmetic overflow while computing the curve")]
    Overflow,

    /// A reserve that must be strictly positive is zero: it would be a division by zero.
    #[error("a curve reserve is empty")]
    EmptyReserves,

    /// The numbers cannot describe a real curve: more real tokens than virtual ones, a
    /// transition that would take more than a reserve holds, or progress on a wrong baseline.
    /// Usually a corrupted snapshot, or a caller mixing data from two curves.
    #[error("the curve state is inconsistent")]
    InconsistentState,

    /// The amount to trade is zero. Pump.fun rejects it too, and a quote for nothing is a bug
    /// in the caller rather than a legitimate `0`.
    #[error("the amount to trade must be greater than zero")]
    ZeroAmount,

    /// The curve has graduated (`complete == true`): it no longer trades, so any quote would be
    /// invented. After migration the price comes from the AMM pool, not from this module.
    #[error("the bonding curve is complete and no longer trades")]
    CurveComplete,

    /// The amount is so small that the fees (rounded up) eat all of it: nothing would reach the
    /// curve, or nothing would be paid out. The program refuses such a trade as well.
    #[error("the amount is too small: fees leave nothing to trade")]
    AmountTooSmall,

    /// The trade asks for more than the curve really holds: more tokens than `real_token_reserves`
    /// on a buy, more SOL than `real_sol_reserves` on a sell. On-chain a buy past the end is
    /// partially filled; we refuse instead of guessing the fill, because "no invented price" is
    /// a rule of the project.
    #[error("the trade exceeds what the curve really holds")]
    ExceedsRealReserves,

    /// The fee rates are impossible: protocol + creator is more than 100 % (10 000 bps).
    #[error("fee rates add up to more than 100 %")]
    InvalidFeeRate,
}

/// Shorthand used across the crate: `Result<u64>` instead of `Result<u64, CoreError>`.
pub type Result<T> = std::result::Result<T, CoreError>;
