//! Settings of the paper trading simulation (spec § 11), validated once ("parse, don't validate").

use std::ops::Deref;

use crate::curve::{CurveState, FeeBps, INITIAL_VIRTUAL_SOL_RESERVES, LAMPORTS_PER_SOL};
use crate::filters::{Bps, ConfigError, FULL_BPS};

/// Size, exits and timing of a simulated position. Instants and durations are Unix **seconds**,
/// like every other instant of the core.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PaperConfig {
    /// SOL spent on each simulated buy, in lamports, fees included.
    pub position_lamports: u64,
    /// Delay between a decision and its simulated execution, in seconds. Applied to the entry
    /// **and** to the exit: the price is never the one of the instant the decision was made.
    pub latency_secs: u64,
    /// Sell once the position is worth this much more than it cost (`5 000` = +50 %).
    pub take_profit_bps: Bps,
    /// Sell once the position is worth this much less than it cost (`2 500` = −25 %).
    pub stop_loss_bps: Bps,
    /// Sell when the position has been held this long, in seconds, whatever its value.
    pub max_duration_secs: u64,
    /// A curve snapshot older than this (seconds) at the execution instant cannot price it: the
    /// curve may have traded since. The execution is then unevaluable, never priced on old data.
    pub max_curve_age_secs: u64,
    /// Longest delay between a snapshot's `at` and its arrival in the database, in seconds.
    /// `simulate` only trusts the snapshots up to `now − max_ingest_lag_secs` (all of them have
    /// arrived by then), so a snapshot ingested late can never change an outcome already returned.
    /// The price of it: every outcome is reported that much later. Must not exceed
    /// `max_curve_age_secs`.
    pub max_ingest_lag_secs: u64,
    /// Fee rates of the simulated buys and sells. Pump.fun's rates change: read them from the
    /// chain and override this placeholder (same one as `FilterConfig::fees`).
    pub fees: FeeBps,
}

/// A [`PaperConfig`] that passed [`PaperConfig::validate`]: the only kind `simulate` accepts.
/// Private field, read access through `Deref` (same pattern as `filters::ValidConfig`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ValidPaperConfig(PaperConfig);

impl Deref for ValidPaperConfig {
    type Target = PaperConfig;

    fn deref(&self) -> &PaperConfig {
        &self.0
    }
}

impl Default for ValidPaperConfig {
    fn default() -> Self {
        PaperConfig::default()
            .validate()
            .expect("the default paper config is valid")
    }
}

impl TryFrom<PaperConfig> for ValidPaperConfig {
    type Error = ConfigError;

    fn try_from(config: PaperConfig) -> Result<Self, ConfigError> {
        config.validate()
    }
}

impl Default for PaperConfig {
    /// 0.1 SOL per position, 5 s of latency, +50 % / −25 %, 3 min at most (a scalping tool),
    /// snapshots up to 60 s old, arriving at most 10 s late (a hypothesis: measure the worker's real lag).
    fn default() -> Self {
        Self {
            position_lamports: LAMPORTS_PER_SOL / 10,
            latency_secs: 5,
            take_profit_bps: 5_000,
            stop_loss_bps: 2_500,
            max_duration_secs: 3 * 60,
            max_curve_age_secs: 60,
            max_ingest_lag_secs: 10,
            fees: FeeBps::new(100, 50).expect("100 + 50 bps is below 100 %"),
        }
    }
}

impl PaperConfig {
    /// Checks every setting, returns the first refusal.
    pub fn validate(self) -> Result<ValidPaperConfig, ConfigError> {
        if self.latency_secs == 0 {
            return Err(refuse(
                "latency_secs",
                "must be at least 1 s: the price of the instant of the signal is never reachable",
            ));
        }
        if self.take_profit_bps == 0 {
            return Err(refuse(
                "take_profit_bps",
                "must be above 0: a take profit at break-even is below the fees and means nothing",
            ));
        }
        if self.stop_loss_bps == 0 || self.stop_loss_bps >= FULL_BPS {
            return Err(refuse(
                "stop_loss_bps",
                "must be in 1..10 000: 0 sells at once, 10 000 (−100 %) never triggers",
            ));
        }
        if self.max_duration_secs == 0 {
            return Err(refuse(
                "max_duration_secs",
                "must be above 0: every position would be sold at once",
            ));
        }
        if self.max_curve_age_secs == 0 {
            return Err(refuse(
                "max_curve_age_secs",
                "must be above 0: no snapshot is ever taken at the exact execution second",
            ));
        }
        if self.max_ingest_lag_secs > self.max_curve_age_secs {
            return Err(refuse(
                "max_ingest_lag_secs",
                "must not exceed max_curve_age_secs: a snapshot arriving that late is already too old to price anything",
            ));
        }
        // The position must be buyable on a fresh curve: too small (fees eat it) or larger than
        // what the curve sells, and no simulation could ever open.
        if CurveState::INITIAL
            .buy_quote(self.position_lamports, self.fees)
            .is_err()
        {
            return Err(refuse(
                "position_lamports",
                "cannot be bought on a fresh curve (zero, too small for the fees, or larger than the curve sells)",
            ));
        }
        // The position is valued and sold on snapshots that do not contain our buy, with our SOL
        // added back to their real reserves (`with_our_sol`). Real reserves may never exceed the
        // virtual ones, which hold 30 SOL more than the real ones on any snapshot: a position
        // above 30 SOL could be bought, then never valued nor sold (`InconsistentState`).
        if self.position_lamports > INITIAL_VIRTUAL_SOL_RESERVES {
            return Err(refuse(
                "position_lamports",
                "cannot exceed 30 SOL (the curve's initial virtual SOL): the position could be bought but never sold",
            ));
        }
        Ok(ValidPaperConfig(self))
    }
}

fn refuse(field: &'static str, reason: &'static str) -> ConfigError {
    ConfigError { field, reason }
}
