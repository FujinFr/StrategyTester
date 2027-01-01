//! Results of the paper positions: what is read back from `paperpositions`, and the mirror of
//! `memecoin/api/src/modules/paper/entities/paper-performance.entity.ts` (`paperperformances`).

use chrono::{DateTime, Utc};
use memecoin_core::{Execution, MIN_CLOSED_POSITIONS, Performance, PositionResult};
use mongodb::bson::{self, Decimal128};
use serde::{Deserialize, Serialize};
use std::num::NonZeroU64;

use super::curve_snapshot::decimal128_to_u64;
use super::paper::{PaperStrategy, secs_from_date};
use crate::utils::mongo::date;

/// The largest integer a JS number holds exactly (2^53 − 1).
const JS_MAX_SAFE_INTEGER: i64 = 9_007_199_254_740_991;
/// The largest integer a Decimal128 holds exactly: 34 digits.
const DECIMAL128_MAX: i128 = 10_i128.pow(34) - 1;

/// The fields of a `paperpositions` document the results are computed on.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionResultDoc {
    /// Only checked: an unknown strategy makes the position unreadable.
    #[serde(default, rename = "strategy")]
    _strategy: PaperStrategy,
    status: String,
    opened_at: bson::DateTime,
    closed_at: Option<bson::DateTime>,
    entry_sol_lamports: Decimal128,
    exit_sol_lamports: Option<Decimal128>,
    unevaluable_reason: Option<String>,
}

impl PositionResultDoc {
    /// `None` when nothing can be concluded from the document: an unknown status or reason, a closed
    /// position without its sale, an amount that is not a `u64`, snapshots that were out of order.
    pub fn result(&self) -> Option<PositionResult> {
        let entry: Execution = execution(self.opened_at, self.entry_sol_lamports)?;
        match (self.status.as_str(), self.unevaluable_reason.as_deref()) {
            ("open", _) => Some(PositionResult::Open { entry }),
            ("closed", _) => Some(PositionResult::Closed {
                entry,
                exit: execution(self.closed_at?, self.exit_sol_lamports?)?,
            }),
            ("unevaluable", Some("curveComplete")) => Some(PositionResult::Graduated { entry }),
            ("unevaluable", Some("noCurve" | "staleCurve" | "unpriceable")) => {
                Some(PositionResult::ExitUnpriced { entry })
            }
            _ => None,
        }
    }
}

fn execution(at: bson::DateTime, sol_lamports: Decimal128) -> Option<Execution> {
    Some(Execution {
        at: secs_from_date(at)?,
        sol_lamports: decimal128_to_u64(sol_lamports)?,
    })
}

/// The results of one strategy, in `paperperformances`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperPerformanceDoc {
    /// The name of the strategy.
    #[serde(rename = "_id")]
    pub id: String,
    pub computed_at: bson::DateTime,
    pub initial_capital_lamports: Decimal128,
    pub open_positions: i64,
    pub closed_positions: i64,
    pub graduated_positions: i64,
    pub unpriced_positions: i64,
    pub unreadable_positions: i64,
    pub wins: i64,
    pub losses: i64,
    pub net_pnl_lamports: Decimal128,
    pub win_rate_bps: Option<i64>,
    pub expectancy_lamports: Option<Decimal128>,
    pub profit_factor_bps: Option<i64>,
    pub max_drawdown_lamports: Decimal128,
    pub max_drawdown_bps: i64,
    pub peak_exposure_lamports: Decimal128,
    pub unresolved_lamports: Decimal128,
    pub is_sample_too_small: bool,
    pub min_closed_positions: i64,
}

impl PaperPerformanceDoc {
    /// `unreadable`: how many stored positions had to be left out of `performance`.
    pub fn new(
        strategy: PaperStrategy,
        performance: &Performance,
        initial_capital_lamports: NonZeroU64,
        unreadable: u64,
        computed_at: DateTime<Utc>,
    ) -> Self {
        let counts = &performance.counts;
        Self {
            id: strategy.as_str().to_owned(),
            computed_at: date(computed_at),
            initial_capital_lamports: decimal(initial_capital_lamports.get()),
            open_positions: number(counts.open),
            closed_positions: number(counts.closed),
            graduated_positions: number(counts.graduated),
            unpriced_positions: number(counts.exit_unpriced),
            unreadable_positions: number(unreadable),
            wins: number(performance.wins),
            losses: number(performance.losses),
            net_pnl_lamports: decimal(performance.net_pnl_lamports),
            win_rate_bps: performance.win_rate_bps.map(number),
            expectancy_lamports: performance.expectancy_lamports.map(decimal),
            profit_factor_bps: performance.profit_factor_bps.map(number),
            max_drawdown_lamports: decimal(performance.max_drawdown.lamports),
            max_drawdown_bps: number(performance.max_drawdown.bps),
            peak_exposure_lamports: decimal(performance.peak_exposure_lamports),
            unresolved_lamports: decimal(performance.unresolved_lamports),
            is_sample_too_small: performance.sample_too_small,
            min_closed_positions: number(MIN_CLOSED_POSITIONS),
        }
    }
}

/// A count or a ratio, capped to what the API reads exactly as a JS number.
pub(super) fn number(value: impl TryInto<i64>) -> i64 {
    value
        .try_into()
        .unwrap_or(JS_MAX_SAFE_INTEGER)
        .min(JS_MAX_SAFE_INTEGER)
}

/// A signed amount of lamports, exponent 0. Capped at 34 digits, far above any sum of `u64` amounts
/// that fits in memory.
fn decimal(value: impl TryInto<i128>) -> Decimal128 {
    value
        .try_into()
        .unwrap_or(DECIMAL128_MAX)
        .clamp(-DECIMAL128_MAX, DECIMAL128_MAX)
        .to_string()
        .parse()
        .expect("34 digits fit a Decimal128 exactly")
}

#[cfg(test)]
mod tests {
    use memecoin_core::summarize;
    use mongodb::bson::{Bson, Document, doc};

    use super::*;

    const CAPITAL: NonZeroU64 = NonZeroU64::new(1_000).unwrap();

    fn amount(text: &str) -> Bson {
        Bson::Decimal128(text.parse().unwrap())
    }

    fn date(secs: i64) -> bson::DateTime {
        bson::DateTime::from_millis(secs * 1_000)
    }

    fn position(status: &str, more: Document) -> Document {
        let mut position = doc! {
            "status": status, "openedAt": date(10), "entrySolLamports": amount("100"),
        };
        position.extend(more);
        position
    }

    fn result(position: Document) -> Option<PositionResult> {
        bson::from_document::<PositionResultDoc>(position)
            .unwrap()
            .result()
    }

    #[test]
    fn a_stored_position_gives_back_its_result() {
        let entry = Execution {
            at: 10,
            sol_lamports: 100,
        };
        let exit = Execution {
            at: 20,
            sol_lamports: 150,
        };
        let sale = doc! { "closedAt": date(20), "exitSolLamports": amount("150") };
        let reason = |reason: &str| doc! { "unevaluableReason": reason };
        for (stored, expected) in [
            (position("open", doc! {}), PositionResult::Open { entry }),
            (
                position("closed", sale),
                PositionResult::Closed { entry, exit },
            ),
            (
                position("unevaluable", reason("curveComplete")),
                PositionResult::Graduated { entry },
            ),
            (
                position("unevaluable", reason("staleCurve")),
                PositionResult::ExitUnpriced { entry },
            ),
            (
                position("unevaluable", reason("noCurve")),
                PositionResult::ExitUnpriced { entry },
            ),
            (
                position("unevaluable", reason("unpriceable")),
                PositionResult::ExitUnpriced { entry },
            ),
        ] {
            assert_eq!(result(stored), Some(expected));
        }
    }

    #[test]
    fn a_position_that_makes_no_sense_has_no_result() {
        let no_date = doc! { "exitSolLamports": amount("150") };
        let bad_amount = doc! { "closedAt": date(20), "exitSolLamports": amount("1.5") };
        for stored in [
            position("closed", doc! {}),
            position("closed", no_date),
            position("closed", bad_amount),
            position("sold", doc! {}),
            position("unevaluable", doc! {}),
            position(
                "unevaluable",
                doc! { "unevaluableReason": "unsortedSnapshots" },
            ),
            position("unevaluable", doc! { "unevaluableReason": "newReason" }),
            position("open", doc! { "openedAt": date(-1) }),
        ] {
            assert_eq!(result(stored.clone()), None, "{stored}");
        }
    }

    #[test]
    fn a_report_keeps_the_signs_and_the_missing_ratios() {
        let closed = |received: u64| PositionResult::Closed {
            entry: Execution {
                at: 1,
                sol_lamports: 100,
            },
            exit: Execution {
                at: 2,
                sol_lamports: received,
            },
        };
        let now: DateTime<Utc> = DateTime::from_timestamp(1_800_000_000, 0).unwrap();
        let loss = summarize(&[closed(40)], CAPITAL);
        let loss = PaperPerformanceDoc::new(PaperStrategy::Filtered, &loss, CAPITAL, 3, now);
        assert_eq!(loss.net_pnl_lamports.to_string(), "-60");
        assert_eq!(loss.expectancy_lamports.unwrap().to_string(), "-60");
        assert_eq!(loss.profit_factor_bps, Some(0));
        assert_eq!(loss.max_drawdown_bps, 600);
        assert_eq!((loss.closed_positions, loss.unreadable_positions), (1, 3));
        assert!(loss.is_sample_too_small);

        let empty = PaperPerformanceDoc::new(
            PaperStrategy::Baseline,
            &summarize(&[], CAPITAL),
            CAPITAL,
            0,
            now,
        );
        let empty: Document = bson::to_document(&empty).unwrap();
        assert_eq!(empty.get("winRateBps"), Some(&Bson::Null));
        assert_eq!(empty.get_str("_id"), Ok("baseline"));
        assert_eq!(empty.get_i64("minClosedPositions"), Ok(100));
    }

    #[test]
    fn values_too_large_are_capped_instead_of_wrapping() {
        assert_eq!(number(u128::MAX), JS_MAX_SAFE_INTEGER);
        assert_eq!(number(u64::MAX), JS_MAX_SAFE_INTEGER);
        assert_eq!(decimal(u128::MAX).to_string(), "9".repeat(34));
        assert_eq!(
            decimal(i128::MIN).to_string(),
            format!("-{}", "9".repeat(34))
        );
    }
}
