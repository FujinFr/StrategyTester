//! What the worker measured about one token — the *input* of the filters.
//!
//! Every measurement is optional (`None` = "not measured") and carries the instant it was observed,
//! so the filters can tell "missing" and "too old" apart from "bad". Instants are Unix seconds
//! (`u64`): the core stays free of any clock or date library, the caller passes `now` explicitly.
//!
//! ⚠️ Instants are in **seconds**. A JavaScript `Date.now()` or a Mongo `Date` is in
//! **milliseconds**: divide by 1 000 at the worker's boundary, never inside the core. A value left
//! in milliseconds reads as ~1 000× in the future and quarantines every criterion.

use thiserror::Error;

use crate::curve::CurveState;

/// A share expressed in basis points (1/10 000): `2 500` = 25 %. Integers only, never `f64`.
pub type Bps = u32;

/// 100 % in basis points: the largest value a share can take.
pub(crate) const FULL_BPS: Bps = crate::curve::FULL_BPS as Bps;

/// A value together with the instant (Unix seconds) it was observed.
///
/// `#[derive(Copy)]` on a generic struct only applies when `T: Copy` too: `Measured<u32>` is `Copy`,
/// `Measured<Vec<u8>>` would not be.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Measured<T> {
    /// The measured value.
    pub value: T,
    /// When it was observed, in Unix seconds.
    pub observed_at: u64,
}

/// Why a measurement cannot be used at a given instant.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum FreshnessError {
    /// Observed more than the allowed age ago.
    #[error("observed {age_secs} s ago, older than the allowed age")]
    Stale { age_secs: u64 },
    /// Dated after "now": a clock skew, never treated as fresh.
    #[error("observed after now (clock skew)")]
    InTheFuture,
}

impl<T> Measured<T> {
    /// The value if it was observed at most `max_age_secs` before `now` (the limit included).
    /// The one freshness rule of the crate: the filters and the score both read it.
    pub fn fresh_at(&self, now: u64, max_age_secs: u64) -> Result<&T, FreshnessError> {
        // `checked_sub` is `None` when `observed_at > now`: no underflow, an explicit refusal.
        let age_secs = now
            .checked_sub(self.observed_at)
            .ok_or(FreshnessError::InTheFuture)?;
        if age_secs > max_age_secs {
            return Err(FreshnessError::Stale { age_secs });
        }
        Ok(&self.value)
    }
}

/// Which authorities of the token are still active (a revoked authority is the normal case).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Authorities {
    /// The mint authority can still create new tokens.
    pub mint_active: bool,
    /// The freeze authority can still freeze holders' accounts.
    pub freeze_active: bool,
}

/// Everything the filters look at. `Default` is "nothing measured yet" (every field `None`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct TokenObservation {
    /// Creation instant of the token (Unix seconds). It is a fact that never changes, so it needs
    /// no observation date: the age is computed from it at evaluation time.
    pub created_at: Option<u64>,
    /// State of the bonding curve.
    pub curve: Option<Measured<CurveState>>,
    /// Distinct buyers over the last 5 minutes.
    pub distinct_buyers_5m: Option<Measured<u32>>,
    /// Share held by the creator and the wallets detected as linked to them.
    pub creator_share_bps: Option<Measured<Bps>>,
    /// Share bought in the creation slot and the N following ones (bundles, snipers).
    pub early_buy_share_bps: Option<Measured<Bps>>,
    /// Share of the top 10 holders, **excluding** the curve account and documented technical accounts.
    pub top10_share_bps: Option<Measured<Bps>>,
    /// Share of the creator's position they have sold so far (cumulative, so several small sales add up).
    pub creator_sold_bps: Option<Measured<Bps>>,
    /// Mint / freeze authorities.
    pub authorities: Option<Measured<Authorities>>,

    // The measures below are read by the opportunity score (`crate::score`) only: the filters
    // ignore them, so a token without them is judged exactly as before.
    /// Volume traded over the last 5 minutes (buys + sells), in lamports.
    pub volume_5m_lamports: Option<Measured<u64>>,
    /// Number of trades over the last 5 minutes.
    pub trades_5m: Option<Measured<u32>>,
    /// Distinct sellers over the last 5 minutes (a wallet count, never a count of independent investors).
    pub distinct_sellers_5m: Option<Measured<u32>>,
    /// Share of the 5-minute volume traded by wallets that both bought and sold the token inside
    /// the window (repeated round trips: the usual shape of artificial volume).
    pub round_trip_share_bps: Option<Measured<Bps>>,
}

impl TokenObservation {
    /// The same without the measures observed more than `max_age_secs` before `now`: what is still
    /// known at that instant. The curve stays: it is only heard of when it moves, so an old state is
    /// most likely the current one.
    #[must_use]
    pub fn without_stale(self, now: u64, max_age_secs: u64) -> Self {
        Self {
            created_at: self.created_at,
            curve: self.curve,
            distinct_buyers_5m: keep_fresh(self.distinct_buyers_5m, now, max_age_secs),
            creator_share_bps: keep_fresh(self.creator_share_bps, now, max_age_secs),
            early_buy_share_bps: keep_fresh(self.early_buy_share_bps, now, max_age_secs),
            top10_share_bps: keep_fresh(self.top10_share_bps, now, max_age_secs),
            creator_sold_bps: keep_fresh(self.creator_sold_bps, now, max_age_secs),
            authorities: keep_fresh(self.authorities, now, max_age_secs),
            volume_5m_lamports: keep_fresh(self.volume_5m_lamports, now, max_age_secs),
            trades_5m: keep_fresh(self.trades_5m, now, max_age_secs),
            distinct_sellers_5m: keep_fresh(self.distinct_sellers_5m, now, max_age_secs),
            round_trip_share_bps: keep_fresh(self.round_trip_share_bps, now, max_age_secs),
        }
    }
}

fn keep_fresh<T>(measure: Option<Measured<T>>, now: u64, max_age_secs: u64) -> Option<Measured<T>> {
    measure.filter(|measure| measure.fresh_at(now, max_age_secs).is_ok())
}
