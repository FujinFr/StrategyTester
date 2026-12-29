//! The reasons of a verdict as sentences, in English like the application that shows them.
//!
//! ```text
//!  Reason, Risk, Positive, MissingData, Doubt, HypePart, ReputationPart ──► "creator share: 25% (10% at most)"
//! ```

use std::cmp::Ordering;
use std::fmt;

use crate::curve::LAMPORTS_PER_SOL;
use crate::filters::{Criterion, FULL_BPS, Reason};
use crate::hype::{HypeMeasure, HypeOutcome, HypePart};
use crate::purchases::Doubt;
use crate::reputation::{MIN_PAST_TOKENS, ReputationMeasure, ReputationPart};
use crate::score::{Absence, Factor, MissingData, Positive, Risk};

impl fmt::Display for Reason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match *self {
            Reason::BelowMinimum {
                criterion,
                value,
                min,
            } => {
                let unit = criterion.unit();
                let (value, min) = (unit.of(value), unit.of(min));
                write!(f, "{criterion}: {value} ({min} at least)")
            }
            Reason::AboveMaximum {
                criterion,
                value,
                max,
            } => {
                let unit = criterion.unit();
                let (value, max) = (unit.of(value), unit.of(max));
                write!(f, "{criterion}: {value} ({max} at most)")
            }
            Reason::CurveComplete => f.write_str("the curve is complete: the token has left it"),
            Reason::BuyNotPossible => {
                f.write_str("the curve does not hold enough tokens for the simulated buy")
            }
            Reason::NearThreshold {
                criterion,
                value,
                limit,
            } => near_limit(f, criterion, value, limit),
            Reason::Missing { criterion } => write!(f, "{criterion}: missing data"),
            Reason::Stale {
                criterion,
                age_secs,
                ..
            } => write!(f, "{criterion}: data too old ({age_secs} s)"),
            Reason::ObservedInTheFuture { criterion } => {
                write!(f, "{criterion}: data dated in the future")
            }
            Reason::ActiveAuthority { mint, freeze } => active_authority(f, mint, freeze),
            Reason::OutOfRange { criterion, .. } => write!(f, "{criterion}: impossible value"),
            Reason::CurveUnreadable { .. } => {
                f.write_str("the reserves of the curve do not add up")
            }
        }
    }
}

impl fmt::Display for Risk {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match *self {
            Risk::ActiveAuthority { mint, freeze } => active_authority(f, mint, freeze),
            Risk::ArtificialVolume {
                round_trip_share_bps,
                ..
            } => {
                let share = Unit::Share.of(round_trip_share_bps.into());
                write!(
                    f,
                    "volume probably artificial: {share} comes from accounts that buy and sell back"
                )
            }
            Risk::NearFilterLimit {
                criterion,
                value,
                limit,
            } => near_limit(f, criterion, value, limit),
        }
    }
}

impl fmt::Display for Positive {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.factor {
            // 0 or 1 is not a measure anybody reads
            Factor::Authorities => f.write_str("nobody can mint or freeze tokens any more"),
            factor => write!(f, "{factor}: {}", factor.unit().of(self.value)),
        }
    }
}

impl fmt::Display for MissingData {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let factor = self.factor;
        match self.absence {
            Absence::NotObserved => write!(f, "{factor}: not measured"),
            Absence::Stale { age_secs } => write!(f, "{factor}: too old ({age_secs} s)"),
            Absence::ObservedInTheFuture => write!(f, "{factor}: dated in the future"),
            Absence::Unusable => write!(f, "{factor}: unusable"),
        }
    }
}

impl fmt::Display for Doubt {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match *self {
            Doubt::SeveralTokensGained => f.write_str("several tokens received at once"),
            Doubt::TokenGiven => f.write_str("swapped for another token: no price in SOL"),
            Doubt::NotFeePayer => {
                f.write_str("another account paid the fees: the wallet may not have signed")
            }
            Doubt::PaidTooLittle { lamports } => {
                // below 0.005 SOL: two decimals would write 0
                let millionths = lamports / (LAMPORTS_PER_SOL / 1_000_000);
                write!(
                    f,
                    "0.{millionths:06} SOL given: too little to tell a price from account fees"
                )
            }
            Doubt::AmountTooLarge => f.write_str("impossible amount"),
        }
    }
}

impl fmt::Display for HypePart {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let measure = self.measure;
        match self.outcome {
            HypeOutcome::Graded { ratio_bps, .. } => {
                let usual = u64::from(FULL_BPS);
                let gap = Unit::Share.of(ratio_bps.abs_diff(usual));
                match ratio_bps.cmp(&usual) {
                    Ordering::Equal => write!(f, "{measure}: at its average"),
                    Ordering::Greater => write!(f, "{measure}: {gap} above its average"),
                    Ordering::Less => write!(f, "{measure}: {gap} below its average"),
                }
            }
            HypeOutcome::NotMeasured => write!(f, "{measure}: not measured"),
            HypeOutcome::ShortHistory { points, needed } => {
                write!(f, "{measure}: history too short ({points} of {needed})")
            }
            HypeOutcome::EmptyHistory => {
                write!(
                    f,
                    "{measure}: nothing to compare with, the history is empty"
                )
            }
        }
    }
}

impl fmt::Display for HypeMeasure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            HypeMeasure::SolPrice => "SOL price",
            HypeMeasure::Creations => "tokens created per hour",
            HypeMeasure::TokenVolume => "average volume of a token",
        })
    }
}

impl fmt::Display for ReputationPart {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let Self {
            measure, sample, ..
        } = *self;
        let Some(value) = self.value else {
            return write!(
                f,
                "{measure}: not enough history ({sample} of {MIN_PAST_TOKENS} tokens)"
            );
        };
        match measure {
            ReputationMeasure::AverageScore => {
                write!(f, "{measure}: {value} out of 100 ({sample} tokens scored)")
            }
            ReputationMeasure::Rejected | ReputationMeasure::EarlySales => {
                let share = Unit::Share.of(value.into());
                write!(f, "{measure}: {share} ({sample} tokens analysed)")
            }
        }
    }
}

impl fmt::Display for ReputationMeasure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            ReputationMeasure::Rejected => "rejected by the filters",
            ReputationMeasure::AverageScore => "average score",
            ReputationMeasure::EarlySales => "more than half sold back within minutes",
        })
    }
}

fn near_limit(
    f: &mut fmt::Formatter<'_>,
    criterion: Criterion,
    value: u64,
    limit: u64,
) -> fmt::Result {
    let unit = criterion.unit();
    let (value, limit) = (unit.of(value), unit.of(limit));
    write!(f, "{criterion}: {value}, close to the limit ({limit})")
}

fn active_authority(f: &mut fmt::Formatter<'_>, mint: bool, freeze: bool) -> fmt::Result {
    f.write_str(match (mint, freeze) {
        (true, false) => "the creator can still mint tokens",
        (false, true) => "the creator can still freeze accounts",
        _ => "the creator can still mint tokens and freeze accounts",
    })
}

impl fmt::Display for Criterion {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Criterion::Age => "age",
            Criterion::Curve => "state of the curve",
            Criterion::CurveDepth => "SOL deposited in the curve",
            Criterion::Slippage => "slippage of the simulated buy",
            Criterion::Buyers => "distinct buyers over 5 min",
            Criterion::CreatorShare => "creator share",
            Criterion::EarlyBuys => "share bought in the first blocks",
            Criterion::TopHolders => "share of the 10 largest holders",
            Criterion::CreatorSells => "share sold back by the creator",
            Criterion::Authorities => "rights over the token",
        })
    }
}

impl fmt::Display for Factor {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.criterion() {
            Some(criterion) => criterion.fmt(f),
            None => f.write_str(match self {
                Factor::RoundTrips => "share of round trips in the volume",
                Factor::Volume => "volume over 5 min",
                Factor::BuyPressure => "share of buyers among traders",
                Factor::AverageTrade => "average trade size",
                _ => "trades per buyer",
            }),
        }
    }
}

impl Criterion {
    fn unit(self) -> Unit {
        match self {
            Criterion::Age => Unit::Seconds,
            Criterion::CurveDepth => Unit::Lamports,
            Criterion::Buyers | Criterion::Curve | Criterion::Authorities => Unit::Count,
            Criterion::Slippage
            | Criterion::CreatorShare
            | Criterion::EarlyBuys
            | Criterion::TopHolders
            | Criterion::CreatorSells => Unit::Share,
        }
    }
}

impl Factor {
    /// The filter criterion that measures the same thing.
    fn criterion(self) -> Option<Criterion> {
        match self {
            Factor::CreatorShare => Some(Criterion::CreatorShare),
            Factor::EarlyBuys => Some(Criterion::EarlyBuys),
            Factor::CreatorSells => Some(Criterion::CreatorSells),
            Factor::Authorities => Some(Criterion::Authorities),
            Factor::CurveDepth => Some(Criterion::CurveDepth),
            Factor::Slippage => Some(Criterion::Slippage),
            Factor::TopHolders => Some(Criterion::TopHolders),
            Factor::DistinctBuyers => Some(Criterion::Buyers),
            Factor::RoundTrips
            | Factor::Volume
            | Factor::BuyPressure
            | Factor::AverageTrade
            | Factor::TradesPerBuyer => None,
        }
    }

    fn unit(self) -> Unit {
        match self {
            Factor::RoundTrips | Factor::BuyPressure => Unit::Share,
            Factor::Volume | Factor::AverageTrade => Unit::Lamports,
            Factor::TradesPerBuyer => Unit::Hundredths,
            _ => self.criterion().map_or(Unit::Count, Criterion::unit),
        }
    }
}

/// How a raw number is written.
#[derive(Debug, Clone, Copy)]
enum Unit {
    Seconds,
    Lamports,
    /// Basis points, written in %.
    Share,
    Hundredths,
    Count,
}

impl Unit {
    fn of(self, value: u64) -> Quantity {
        Quantity { value, unit: self }
    }
}

struct Quantity {
    value: u64,
    unit: Unit,
}

impl fmt::Display for Quantity {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let value = self.value;
        match self.unit {
            Unit::Seconds => write!(f, "{value} s"),
            // cut, not rounded: 4.999 SOL must not read as the 5 SOL it did not reach
            Unit::Lamports => {
                hundredths(f, value / (LAMPORTS_PER_SOL / 100))?;
                f.write_str(" SOL")
            }
            Unit::Share => {
                hundredths(f, value)?;
                f.write_str("%")
            }
            Unit::Hundredths => hundredths(f, value),
            Unit::Count => write!(f, "{value}"),
        }
    }
}

/// `1250` as `12.5`, without useless zeros.
fn hundredths(f: &mut fmt::Formatter<'_>, value: u64) -> fmt::Result {
    let (whole, rest) = (value / 100, value % 100);
    match rest {
        0 => write!(f, "{whole}"),
        _ if rest % 10 == 0 => write!(f, "{whole}.{}", rest / 10),
        _ => write!(f, "{whole}.{rest:02}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reason_gives_the_measure_its_unit_and_the_limit() {
        let share = Reason::AboveMaximum {
            criterion: Criterion::CreatorShare,
            value: 2_505,
            max: 1_000,
        };
        assert_eq!(share.to_string(), "creator share: 25.05% (10% at most)");
        let depth = Reason::BelowMinimum {
            criterion: Criterion::CurveDepth,
            value: 4_999_999_999,
            min: 5_000_000_000,
        };
        assert_eq!(
            depth.to_string(),
            "SOL deposited in the curve: 4.99 SOL (5 SOL at least)"
        );
        let near = Reason::NearThreshold {
            criterion: Criterion::Buyers,
            value: 16,
            limit: 15,
        };
        assert_eq!(
            near.to_string(),
            "distinct buyers over 5 min: 16, close to the limit (15)"
        );
    }

    #[test]
    fn hundredths_are_written_without_useless_zeros() {
        for (value, text) in [(0, "0"), (5, "0.05"), (250, "2.5"), (10_000, "100")] {
            assert_eq!(Unit::Hundredths.of(value).to_string(), text);
        }
    }

    #[test]
    fn every_factor_has_a_name_of_its_own() {
        let mut names: Vec<String> = Factor::ALL.iter().map(ToString::to_string).collect();
        names.sort_unstable();
        names.dedup();
        assert_eq!(names.len(), Factor::ALL.len());
    }

    #[test]
    fn a_reputation_says_its_number_and_how_many_tokens_are_behind() {
        let text = |measure, value, sample| {
            let part = ReputationPart {
                measure,
                value,
                sample,
            };
            part.to_string()
        };
        assert_eq!(
            text(ReputationMeasure::Rejected, Some(7_500), 4),
            "rejected by the filters: 75% (4 tokens analysed)"
        );
        assert_eq!(
            text(ReputationMeasure::AverageScore, Some(60), 3),
            "average score: 60 out of 100 (3 tokens scored)"
        );
        assert_eq!(
            text(ReputationMeasure::EarlySales, None, 2),
            "more than half sold back within minutes: not enough history (2 of 3 tokens)"
        );
    }

    #[test]
    fn a_risk_a_positive_and_a_missing_measure_are_sentences() {
        let authority = Risk::ActiveAuthority {
            mint: true,
            freeze: false,
        };
        assert_eq!(authority.to_string(), "the creator can still mint tokens");
        let volume = Positive {
            factor: Factor::Volume,
            value: 12_300_000_000,
            grade_bps: 9_000,
        };
        assert_eq!(volume.to_string(), "volume over 5 min: 12.3 SOL");
        let missing = MissingData {
            factor: Factor::RoundTrips,
            absence: Absence::NotObserved,
        };
        assert_eq!(
            missing.to_string(),
            "share of round trips in the volume: not measured"
        );
    }
}
