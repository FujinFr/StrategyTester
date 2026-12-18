//! Thresholds of the filters. Nothing is hard-coded in the decision code: it all comes from here.

use std::ops::Deref;

use thiserror::Error;

use super::observation::{Bps, FULL_BPS};
use crate::curve::{CurveState, FeeBps, LAMPORTS_PER_SOL};

/// A threshold, weight or scale that makes no sense (filters and score share this error), with
/// the field name so the message tells what to fix.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
#[error("invalid config: {field}: {reason}")]
pub struct ConfigError {
    /// Name of the offending field.
    pub field: &'static str,
    /// Why it is refused.
    pub reason: &'static str,
}

impl ConfigError {
    /// The error for `field`, refused because of `reason`.
    pub const fn new(field: &'static str, reason: &'static str) -> Self {
        Self { field, reason }
    }
}

/// Thresholds of the eliminatory filters (spec § 6) and of the data freshness (spec § 5).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FilterConfig {
    /// Minimum token age, in seconds.
    pub min_age_secs: u64,
    /// Minimum SOL really deposited in the curve, in lamports.
    pub min_real_sol_lamports: u64,
    /// Minimum distinct buyers over 5 minutes.
    pub min_distinct_buyers_5m: u32,
    /// Maximum share of the creator and their linked wallets.
    pub max_creator_share_bps: Bps,
    /// Maximum share bought in the creation slot and the following ones.
    pub max_early_buy_share_bps: Bps,
    /// Maximum share of the top 10 holders (curve and technical accounts excluded).
    pub max_top10_share_bps: Bps,
    /// Size of the simulated buy used to measure slippage, in lamports.
    pub slippage_probe_lamports: u64,
    /// Maximum slippage of that buy, in basis points, fees included (what a buyer really pays).
    pub max_slippage_bps: u64,
    /// A creator who sold **more** than this share of their position is rejected.
    pub max_creator_sold_bps: Bps,
    /// A measurement older than this (seconds) is stale and cannot back a green light.
    pub max_data_age_secs: u64,
    /// A token that passes everything but sits within this margin of a threshold is only
    /// `Watched`, not yet `EligiblePaper`. `0` switches the rule off.
    pub borderline_margin_bps: Bps,
    /// Fee rates used to simulate the buy. Pump.fun's rates change: read them from the chain
    /// (`Global` / `FeeConfig`) and override this placeholder.
    pub fees: FeeBps,
}

/// A [`FilterConfig`] that passed [`FilterConfig::validate`]: the only kind `evaluate` accepts.
///
/// The field is private and there is no public way to build one without validating, so an
/// invalid config cannot reach the decision code ("parse, don't validate"). Read access goes
/// through `Deref`: `valid.min_age_secs` works like on a plain `FilterConfig`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ValidConfig(FilterConfig);

impl Deref for ValidConfig {
    type Target = FilterConfig;

    fn deref(&self) -> &FilterConfig {
        &self.0
    }
}

impl Default for ValidConfig {
    /// The spec's starting values; the `default_config_is_valid_and_matches_the_spec` test
    /// proves they pass `validate()`, so no check is repeated here.
    fn default() -> Self {
        Self(FilterConfig::default())
    }
}

impl TryFrom<FilterConfig> for ValidConfig {
    type Error = ConfigError;

    fn try_from(config: FilterConfig) -> Result<Self, ConfigError> {
        config.validate()
    }
}

impl Default for FilterConfig {
    /// The starting values of the spec (§ 6), plus the choices documented on each line.
    fn default() -> Self {
        Self {
            min_age_secs: 60,
            min_real_sol_lamports: 5 * LAMPORTS_PER_SOL,
            min_distinct_buyers_5m: 15,
            max_creator_share_bps: 1_000,
            max_early_buy_share_bps: 2_000,
            max_top10_share_bps: 4_000,
            slippage_probe_lamports: LAMPORTS_PER_SOL / 2,
            max_slippage_bps: 500,
            max_creator_sold_bps: 5_000,
            // Choice: one minute. Curve state moves in seconds; the spec leaves the value open.
            max_data_age_secs: 60,
            // Choice: 10 % of each threshold.
            borderline_margin_bps: 1_000,
            // Placeholder: the conservative end of the rates seen (the SDK fixtures, 1 % + 0.5 %).
            // `expect` is acceptable here: 100 + 50 ≤ 10 000 is known at compile time, and the
            // `default_config_is_valid` test would fail first if anyone broke it.
            fees: FeeBps::new(100, 50).expect("100 + 50 bps is below 100 %"),
        }
    }
}

impl FilterConfig {
    /// Refuses thresholds that cannot work together, and hands back the [`ValidConfig`] that
    /// `evaluate` requires. The API will validate the same rules with Zod later; this is the
    /// guard of the pure core, which must not trust its caller.
    pub fn validate(self) -> Result<ValidConfig, ConfigError> {
        let shares = [
            ("max_creator_share_bps", self.max_creator_share_bps),
            ("max_early_buy_share_bps", self.max_early_buy_share_bps),
            ("max_top10_share_bps", self.max_top10_share_bps),
            ("max_creator_sold_bps", self.max_creator_sold_bps),
        ];
        for (field, value) in shares {
            if value > FULL_BPS {
                return Err(ConfigError::new(
                    field,
                    "a share cannot exceed 10 000 bps (100 %)",
                ));
            }
        }
        if self.borderline_margin_bps >= FULL_BPS {
            return Err(ConfigError::new(
                "borderline_margin_bps",
                "must stay below 10 000 bps, otherwise nothing could ever be eligible",
            ));
        }
        let positives = [
            ("min_real_sol_lamports", self.min_real_sol_lamports),
            (
                "min_distinct_buyers_5m",
                u64::from(self.min_distinct_buyers_5m),
            ),
            ("slippage_probe_lamports", self.slippage_probe_lamports),
            ("max_data_age_secs", self.max_data_age_secs),
        ];
        for (field, value) in positives {
            if value == 0 {
                return Err(ConfigError::new(field, "must be greater than zero"));
            }
        }
        // The slippage is measured fees included and the curve never sells below the spot price,
        // so it can never be under the fee rate: a lower limit would reject every single token.
        let fee_floor_bps = self.fees.protocol() + self.fees.creator();
        if self.max_slippage_bps <= fee_floor_bps {
            return Err(ConfigError::new(
                "max_slippage_bps",
                "not above the fees (protocol + creator): every buy would be rejected",
            ));
        }
        // The probe must be priceable on a fresh curve: too small (fees eat it) or too large
        // (more than the curve sells) would make every token fail for a config reason.
        if CurveState::INITIAL
            .buy_quote(self.slippage_probe_lamports, self.fees)
            .is_err()
        {
            return Err(ConfigError::new(
                "slippage_probe_lamports",
                "cannot be priced on a fresh curve (too small for the fees, or larger than the curve sells)",
            ));
        }
        Ok(ValidConfig(self))
    }
}
