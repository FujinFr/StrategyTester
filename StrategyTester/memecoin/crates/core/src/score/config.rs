//! Weights, scales and risk limits of the score. Nothing is hard-coded in the scoring code.
//!
//! Every number below is a **hypothesis** (the spec fixes the four weights and says nothing about
//! the scales): none has been validated on real data. Each is a config field so it can be tuned
//! without touching the logic.

use std::ops::Deref;

use super::report::Pillar;
use crate::curve::{CurveState, FeeBps, LAMPORTS_PER_SOL};
use crate::filters::{Bps, ConfigError, FULL_BPS, FilterConfig, ValidConfig};

/// A linear scale: `worst` earns 0, `best` earns 10 000 bps, linear in between, clamped outside.
///
/// One struct serves both directions: "higher is better" has `best > worst` (depth, volume),
/// "lower is better" has `best < worst` (a share held by the creator). Integers only; the result
/// never decreases when the value moves toward `best`, which is what makes the score monotone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Ramp {
    /// The value that earns nothing (and everything beyond it).
    pub worst: u64,
    /// The value that earns the full grade (and everything beyond it).
    pub best: u64,
}

impl Ramp {
    /// Builds a ramp; [`ScoreConfig::validate`] refuses `worst == best`.
    pub const fn new(worst: u64, best: u64) -> Self {
        Self { worst, best }
    }

    /// The grade of `value`, in bps (0..=10 000).
    pub fn grade(&self, value: u64) -> Bps {
        // Distance covered from `worst` toward `best`, and the whole distance. `saturating_sub`
        // gives 0 for a value on the wrong side of `worst`.
        let (span, covered) = if self.best >= self.worst {
            (self.best - self.worst, value.saturating_sub(self.worst))
        } else {
            (self.worst - self.best, self.worst.saturating_sub(value))
        };
        // `covered.min(span)` clamps beyond `best`. `u128` holds `u64 × 10 000` without overflow.
        // `checked_div` is `None` only for the invalid `worst == best`: 0 rather than a panic.
        let grade = (u128::from(covered.min(span)) * u128::from(FULL_BPS))
            .checked_div(u128::from(span))
            .unwrap_or(0);
        Bps::try_from(grade).unwrap_or(FULL_BPS)
    }
}

/// Points each pillar can give. They must sum to 100, so the total is a score out of 100.
///
/// Unsigned on purpose: a negative weight cannot be written, so it needs no runtime refusal.
/// A weight of 0 switches a pillar off (it earns nothing and does not count in the confidence).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ScoreWeights {
    pub security: u32,
    pub exit: u32,
    pub activity: u32,
    pub distribution: u32,
}

impl ScoreWeights {
    /// The weight of one pillar.
    pub fn of(&self, pillar: Pillar) -> u32 {
        match pillar {
            Pillar::Security => self.security,
            Pillar::Exit => self.exit,
            Pillar::Activity => self.activity,
            Pillar::Distribution => self.distribution,
        }
    }

    /// Sum of the four weights, in `u64` so four `u32::MAX` cannot overflow.
    pub fn total(&self) -> u64 {
        Pillar::ALL
            .iter()
            .map(|&pillar| u64::from(self.of(pillar)))
            .sum()
    }
}

/// Everything the score reads that is not the token itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ScoreConfig {
    /// Points per pillar; the spec's 35 / 15 / 30 / 20 by default.
    pub weights: ScoreWeights,
    /// Highest total a token carrying a critical risk can reach. Must stay below 100.
    pub critical_cap_points: u32,
    /// A round-trip share at or above this is a critical risk (artificial volume).
    /// `round_trip_share.worst` may not exceed it, so a critical share never earns points.
    pub critical_round_trip_bps: Bps,
    /// A measurement older than this (seconds) is missing for the score.
    pub max_data_age_secs: u64,
    /// Size of the simulated buy that measures the slippage, in lamports.
    pub slippage_probe_lamports: u64,
    /// Fee rates of that simulated buy.
    pub fees: FeeBps,
    /// A factor graded at least this is listed as a positive reason.
    pub positive_min_bps: Bps,
    /// Coverage from which the confidence is `High`.
    pub high_confidence_min_coverage_bps: Bps,
    /// Coverage from which the confidence is `Medium` (below: `Low`).
    pub medium_confidence_min_coverage_bps: Bps,

    // --- Scales (barèmes), one per factor ---
    /// Creator share, bps. Lower is better.
    pub creator_share: Ramp,
    /// Early-buy share, bps. Lower is better.
    pub early_buy_share: Ramp,
    /// Share of their position the creator sold, bps. Lower is better.
    pub creator_sold: Ramp,
    /// Round-trip share of the volume, bps. Lower is better. Its `worst` end must be at most
    /// `critical_round_trip_bps`.
    pub round_trip_share: Ramp,
    /// Real SOL in the curve, lamports. Higher is better.
    pub curve_depth_lamports: Ramp,
    /// Slippage of the simulated buy, bps, fees included. Lower is better.
    pub slippage_bps: Ramp,
    /// Volume over 5 minutes, lamports. Higher is better.
    pub volume_5m_lamports: Ramp,
    /// Buyers / (buyers + sellers), bps. Higher is better.
    pub buy_pressure_bps: Ramp,
    /// Volume / trades, lamports. Higher is better.
    pub average_trade_lamports: Ramp,
    /// Top 10 holders share, bps. Lower is better.
    pub top10_share: Ramp,
    /// Distinct buyers over 5 minutes. Higher is better.
    pub distinct_buyers: Ramp,
    /// Trades per distinct buyer, times 100 (so 250 = 2.5 trades each). Lower is better.
    pub trades_per_buyer_x100: Ramp,
}

/// A [`ScoreConfig`] that passed [`ScoreConfig::validate`]: the only kind `score` accepts.
/// Same pattern as `ValidConfig`: private field, read access through `Deref`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ValidScoreConfig(ScoreConfig);

impl Deref for ValidScoreConfig {
    type Target = ScoreConfig;

    fn deref(&self) -> &ScoreConfig {
        &self.0
    }
}

impl Default for ValidScoreConfig {
    /// The `default_score_config_is_valid` test proves the defaults pass `validate()`.
    fn default() -> Self {
        Self(ScoreConfig::default())
    }
}

impl TryFrom<ScoreConfig> for ValidScoreConfig {
    type Error = ConfigError;

    fn try_from(config: ScoreConfig) -> Result<Self, ConfigError> {
        config.validate()
    }
}

/// Round trips from this share of the volume are critical, and earn nothing on their scale.
const DEFAULT_CRITICAL_ROUND_TRIP_BPS: Bps = 3_000;

impl Default for ScoreConfig {
    /// The score config that goes with the default filter config (not validated: a starting point
    /// for `ScoreConfig { field: …, ..ScoreConfig::default() }`, which `validate` then checks).
    fn default() -> Self {
        Self::derived_from(&FilterConfig::default())
    }
}

impl ScoreConfig {
    /// The spec's weights and the choices documented per line, with every value the filters
    /// already own (freshness, probe size, fees, and the limits a scale starts from) **read from
    /// `filters`**, never copied. Build the score config from the same `FilterConfig` that built
    /// the `ValidConfig` given to `evaluate`: a token the filters call fresh is then fresh for the
    /// score too, and a scale starts at the limit the filters really apply.
    ///
    /// Takes the [`ValidConfig`] itself, so the score is built from the very config `evaluate`
    /// runs with. Every valid filter config gives an `Ok` (a strict limit shortens the scale, see
    /// `lower_is_better`); the result is still validated, so a future derivation that breaks a
    /// scale is an `Err` naming the **score** field, never a config that grades the wrong way.
    pub fn for_filters(filters: &ValidConfig) -> Result<ValidScoreConfig, ConfigError> {
        // `&ValidConfig` derefs to `&FilterConfig`: only a config `evaluate` accepts can feed the score.
        Self::derived_from(filters).validate()
    }

    /// The values of [`for_filters`](Self::for_filters), before validation.
    fn derived_from(filters: &FilterConfig) -> Self {
        let sol = LAMPORTS_PER_SOL;
        Self {
            weights: ScoreWeights {
                security: 35,
                exit: 15,
                activity: 30,
                distribution: 20,
            },
            // Choice: 40 of 100, "weak". A critical risk must never leave a token looking good.
            critical_cap_points: 40,
            // Choice: 30 % of the volume made by round-trippers.
            critical_round_trip_bps: DEFAULT_CRITICAL_ROUND_TRIP_BPS,
            max_data_age_secs: filters.max_data_age_secs,
            slippage_probe_lamports: filters.slippage_probe_lamports,
            fees: filters.fees,
            // Choice: three quarters of the scale.
            positive_min_bps: 7_500,
            // Choice: nine factors out of ten measured, then six out of ten.
            high_confidence_min_coverage_bps: 9_000,
            medium_confidence_min_coverage_bps: 6_000,

            // A scale starts ("worst") at the filter limit: a token that barely passes the filter
            // earns nothing on that factor, and a token far from it earns the full grade. When a
            // strict filter limit reaches the usual best end, the scale shrinks to one step past
            // the limit (`lower_is_better` / `higher_is_better`): every valid filter config gives a
            // valid score config.
            creator_share: lower_is_better(u64::from(filters.max_creator_share_bps), 0),
            early_buy_share: lower_is_better(u64::from(filters.max_early_buy_share_bps), 0),
            creator_sold: lower_is_better(u64::from(filters.max_creator_sold_bps), 0),
            round_trip_share: Ramp::new(u64::from(DEFAULT_CRITICAL_ROUND_TRIP_BPS), 0),
            // Choice: full grade at 30 SOL, about a third of the way to graduation.
            curve_depth_lamports: higher_is_better(filters.min_real_sol_lamports, 30 * sol),
            // Choice: full grade at the fees + about 100 bps of price impact (250 bps with the
            // default 150 bps of fees), which a curve holding about 20 SOL of real deposits reaches
            // for a 0.5 SOL buy. Read from the fees: the slippage is measured fees included.
            slippage_bps: lower_is_better(
                filters.max_slippage_bps,
                filters.fees.protocol() + filters.fees.creator() + 100,
            ),
            // Choice: 2 SOL in 5 minutes earns nothing, 20 SOL everything.
            volume_5m_lamports: Ramp::new(2 * sol, 20 * sol),
            // Choice: 3 buyers in 10 earns nothing, 6 in 10 everything.
            buy_pressure_bps: Ramp::new(3_000, 6_000),
            // Choice: 0.02 SOL earns nothing (dust), 0.2 SOL everything.
            average_trade_lamports: Ramp::new(sol / 50, sol / 5),
            top10_share: lower_is_better(u64::from(filters.max_top10_share_bps), 1_500),
            // Choice: from the filter minimum to 80 buyers.
            distinct_buyers: higher_is_better(u64::from(filters.min_distinct_buyers_5m), 80),
            // Choice: 8 trades per buyer earns nothing, 2 everything.
            trades_per_buyer_x100: Ramp::new(800, 200),
        }
    }
}

/// A "lower is better" scale starting at the filter limit `limit`: full grade at `usual_best`,
/// or one unit below the limit when the limit is already at or below `usual_best`. A limit of 0
/// (only 0 passes the filter) becomes `worst = 1`, so the passing value 0 earns the full grade.
fn lower_is_better(limit: u64, usual_best: u64) -> Ramp {
    let worst = limit.max(1);
    Ramp::new(worst, usual_best.min(worst - 1))
}

/// A "higher is better" scale starting at the filter minimum `limit`: full grade at `usual_best`,
/// or one unit above the limit when the limit is already at or above `usual_best`.
fn higher_is_better(limit: u64, usual_best: u64) -> Ramp {
    let worst = limit.min(u64::MAX - 1);
    Ramp::new(worst, usual_best.max(worst + 1))
}

impl ScoreConfig {
    /// Refuses configs that cannot produce a meaningful score and hands back the
    /// [`ValidScoreConfig`] that `score` requires.
    pub fn validate(self) -> Result<ValidScoreConfig, ConfigError> {
        let weights_total = self.weights.total();
        if weights_total != 100 {
            return Err(ConfigError::new(
                "weights",
                "the four weights must sum to exactly 100",
            ));
        }
        if u64::from(self.critical_cap_points) >= weights_total {
            return Err(ConfigError::new(
                "critical_cap_points",
                "must stay below 100: a cap at the maximum would let the other pillars compensate a critical risk",
            ));
        }
        let shares = [
            ("critical_round_trip_bps", self.critical_round_trip_bps),
            ("positive_min_bps", self.positive_min_bps),
            (
                "high_confidence_min_coverage_bps",
                self.high_confidence_min_coverage_bps,
            ),
            (
                "medium_confidence_min_coverage_bps",
                self.medium_confidence_min_coverage_bps,
            ),
        ];
        for (field, value) in shares {
            if value > FULL_BPS {
                return Err(ConfigError::new(field, "cannot exceed 10 000 bps (100 %)"));
            }
        }
        if self.medium_confidence_min_coverage_bps > self.high_confidence_min_coverage_bps {
            return Err(ConfigError::new(
                "medium_confidence_min_coverage_bps",
                "must not exceed the high confidence threshold",
            ));
        }
        if self.max_data_age_secs == 0 {
            return Err(ConfigError::new(
                "max_data_age_secs",
                "must be greater than zero",
            ));
        }
        // 0 would make every measured token a critical risk (any share is >= 0).
        if self.critical_round_trip_bps == 0 {
            return Err(ConfigError::new(
                "critical_round_trip_bps",
                "must be greater than zero, otherwise every measured token would be critical",
            ));
        }
        self.validate_ramps()?;
        // A share from `critical_round_trip_bps` is a critical risk: it must earn nothing on its
        // scale, so the scale's worst end may not lie above the critical threshold.
        if self.round_trip_share.worst > u64::from(self.critical_round_trip_bps) {
            return Err(ConfigError::new(
                "round_trip_share",
                "its worst end must not exceed critical_round_trip_bps (a critical share would earn points)",
            ));
        }
        // Same guard as the filters: the probe must be priceable on a fresh curve, otherwise the
        // slippage factor would be missing for every token because of the config.
        if CurveState::INITIAL
            .buy_quote(self.slippage_probe_lamports, self.fees)
            .is_err()
        {
            return Err(ConfigError::new(
                "slippage_probe_lamports",
                "cannot be priced on a fresh curve (too small for the fees, or larger than the curve sells)",
            ));
        }
        Ok(ValidScoreConfig(self))
    }

    /// Every scale must have two different ends; a scale on a share must stay within 100 %.
    fn validate_ramps(&self) -> Result<(), ConfigError> {
        use Better::{Higher, Lower};
        // (field, ramp, which way is better, is it a share in bps?)
        let ramps = [
            ("creator_share", self.creator_share, Lower, true),
            ("early_buy_share", self.early_buy_share, Lower, true),
            ("creator_sold", self.creator_sold, Lower, true),
            ("round_trip_share", self.round_trip_share, Lower, true),
            (
                "curve_depth_lamports",
                self.curve_depth_lamports,
                Higher,
                false,
            ),
            ("slippage_bps", self.slippage_bps, Lower, false),
            ("volume_5m_lamports", self.volume_5m_lamports, Higher, false),
            ("buy_pressure_bps", self.buy_pressure_bps, Higher, true),
            (
                "average_trade_lamports",
                self.average_trade_lamports,
                Higher,
                false,
            ),
            ("top10_share", self.top10_share, Lower, true),
            ("distinct_buyers", self.distinct_buyers, Higher, false),
            (
                "trades_per_buyer_x100",
                self.trades_per_buyer_x100,
                Lower,
                false,
            ),
        ];
        for (field, ramp, better, is_share) in ramps {
            if ramp.worst == ramp.best {
                return Err(ConfigError::new(
                    field,
                    "worst and best must differ, otherwise the scale grades nothing",
                ));
            }
            // A scale pointing the wrong way would reward exactly what the factor punishes.
            let inverted = match better {
                Lower => ramp.best > ramp.worst,
                Higher => ramp.best < ramp.worst,
            };
            if inverted {
                return Err(ConfigError::new(
                    field,
                    "the scale points the wrong way for this factor",
                ));
            }
            if is_share && ramp.worst.max(ramp.best) > u64::from(FULL_BPS) {
                return Err(ConfigError::new(
                    field,
                    "a share cannot exceed 10 000 bps (100 %)",
                ));
            }
        }
        Ok(())
    }
}

/// Which end of a measure is the good one.
#[derive(Clone, Copy)]
enum Better {
    /// A small value is good (a share held by the creator, a slippage).
    Lower,
    /// A large value is good (a volume, a number of buyers).
    Higher,
}
