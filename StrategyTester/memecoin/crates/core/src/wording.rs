//! The reasons of a verdict as sentences, in French like the application that shows them.
//!
//! ```text
//!  Reason, Risk, Positive, MissingData, Doubt, HypePart, ReputationPart ──► "part du créateur : 25 % (10 % au plus)"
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
                write!(f, "{criterion} : {value} ({min} au moins)")
            }
            Reason::AboveMaximum {
                criterion,
                value,
                max,
            } => {
                let unit = criterion.unit();
                let (value, max) = (unit.of(value), unit.of(max));
                write!(f, "{criterion} : {value} ({max} au plus)")
            }
            Reason::CurveComplete => f.write_str("la courbe est terminée : le token l'a quittée"),
            Reason::BuyNotPossible => {
                f.write_str("la courbe n'a plus assez de tokens pour l'achat simulé")
            }
            Reason::NearThreshold {
                criterion,
                value,
                limit,
            } => near_limit(f, criterion, value, limit),
            Reason::Missing { criterion } => write!(f, "{criterion} : donnée manquante"),
            Reason::Stale {
                criterion,
                age_secs,
                ..
            } => write!(f, "{criterion} : donnée trop ancienne ({age_secs} s)"),
            Reason::ObservedInTheFuture { criterion } => {
                write!(f, "{criterion} : donnée datée du futur")
            }
            Reason::ActiveAuthority { mint, freeze } => active_authority(f, mint, freeze),
            Reason::OutOfRange { criterion, .. } => write!(f, "{criterion} : valeur impossible"),
            Reason::CurveUnreadable { .. } => {
                f.write_str("les réserves de la courbe sont incohérentes")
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
                    "volume sans doute artificiel : {share} vient de comptes qui achètent et revendent"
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
            Factor::Authorities => f.write_str("plus personne ne peut créer ni geler de tokens"),
            factor => write!(f, "{factor} : {}", factor.unit().of(self.value)),
        }
    }
}

impl fmt::Display for MissingData {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let factor = self.factor;
        match self.absence {
            Absence::NotObserved => write!(f, "{factor} : non mesuré"),
            Absence::Stale { age_secs } => write!(f, "{factor} : trop ancien ({age_secs} s)"),
            Absence::ObservedInTheFuture => write!(f, "{factor} : daté du futur"),
            Absence::Unusable => write!(f, "{factor} : inutilisable"),
        }
    }
}

impl fmt::Display for Doubt {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match *self {
            Doubt::SeveralTokensGained => f.write_str("plusieurs tokens reçus à la fois"),
            Doubt::TokenGiven => f.write_str("échange contre un autre token : pas de prix en SOL"),
            Doubt::NotFeePayer => f.write_str(
                "un autre compte a payé les frais : signature du portefeuille incertaine",
            ),
            Doubt::PaidTooLittle { lamports } => {
                // below 0.005 SOL: two decimals would write 0
                let millionths = lamports / (LAMPORTS_PER_SOL / 1_000_000);
                write!(
                    f,
                    "0,{millionths:06} SOL donnés : trop peu pour distinguer un prix de frais de compte"
                )
            }
            Doubt::AmountTooLarge => f.write_str("montant impossible"),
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
                    Ordering::Equal => write!(f, "{measure} : à sa moyenne"),
                    Ordering::Greater => write!(f, "{measure} : {gap} au-dessus de sa moyenne"),
                    Ordering::Less => write!(f, "{measure} : {gap} au-dessous de sa moyenne"),
                }
            }
            HypeOutcome::NotMeasured => write!(f, "{measure} : non mesuré"),
            HypeOutcome::ShortHistory { points, needed } => {
                write!(
                    f,
                    "{measure} : historique trop court ({points} sur {needed})"
                )
            }
            HypeOutcome::EmptyHistory => {
                write!(f, "{measure} : aucun repère, l'historique est vide")
            }
        }
    }
}

impl fmt::Display for HypeMeasure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            HypeMeasure::SolPrice => "prix du SOL",
            HypeMeasure::Creations => "tokens créés par heure",
            HypeMeasure::TokenVolume => "volume moyen d'un token",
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
                "{measure} : pas assez de recul ({sample} sur {MIN_PAST_TOKENS} tokens)"
            );
        };
        match measure {
            ReputationMeasure::AverageScore => {
                write!(f, "{measure} : {value} sur 100 ({sample} tokens notés)")
            }
            ReputationMeasure::Rejected | ReputationMeasure::EarlySales => {
                let share = Unit::Share.of(value.into());
                write!(f, "{measure} : {share} ({sample} tokens analysés)")
            }
        }
    }
}

impl fmt::Display for ReputationMeasure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            ReputationMeasure::Rejected => "rejetés par les filtres",
            ReputationMeasure::AverageScore => "score moyen",
            ReputationMeasure::EarlySales => "plus de la moitié revendue en quelques minutes",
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
    write!(f, "{criterion} : {value}, proche de la limite ({limit})")
}

fn active_authority(f: &mut fmt::Formatter<'_>, mint: bool, freeze: bool) -> fmt::Result {
    f.write_str(match (mint, freeze) {
        (true, false) => "le créateur peut encore créer des tokens",
        (false, true) => "le créateur peut encore geler les comptes",
        _ => "le créateur peut encore créer des tokens et geler les comptes",
    })
}

impl fmt::Display for Criterion {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Criterion::Age => "âge",
            Criterion::Curve => "état de la courbe",
            Criterion::CurveDepth => "SOL déposés dans la courbe",
            Criterion::Slippage => "slippage de l'achat simulé",
            Criterion::Buyers => "acheteurs distincts sur 5 min",
            Criterion::CreatorShare => "part du créateur",
            Criterion::EarlyBuys => "part achetée dans les premiers blocs",
            Criterion::TopHolders => "part des 10 premiers détenteurs",
            Criterion::CreatorSells => "part revendue par le créateur",
            Criterion::Authorities => "droits sur le token",
        })
    }
}

impl fmt::Display for Factor {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.criterion() {
            Some(criterion) => criterion.fmt(f),
            None => f.write_str(match self {
                Factor::RoundTrips => "part du volume en allers-retours",
                Factor::Volume => "volume sur 5 min",
                Factor::BuyPressure => "part des acheteurs parmi les traders",
                Factor::AverageTrade => "taille moyenne d'un trade",
                _ => "trades par acheteur",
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
                f.write_str(" %")
            }
            Unit::Hundredths => hundredths(f, value),
            Unit::Count => write!(f, "{value}"),
        }
    }
}

/// `1250` as `12,5`: the French decimal comma, without useless zeros.
fn hundredths(f: &mut fmt::Formatter<'_>, value: u64) -> fmt::Result {
    let (whole, rest) = (value / 100, value % 100);
    match rest {
        0 => write!(f, "{whole}"),
        _ if rest % 10 == 0 => write!(f, "{whole},{}", rest / 10),
        _ => write!(f, "{whole},{rest:02}"),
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
        assert_eq!(
            share.to_string(),
            "part du créateur : 25,05 % (10 % au plus)"
        );
        let depth = Reason::BelowMinimum {
            criterion: Criterion::CurveDepth,
            value: 4_999_999_999,
            min: 5_000_000_000,
        };
        assert_eq!(
            depth.to_string(),
            "SOL déposés dans la courbe : 4,99 SOL (5 SOL au moins)"
        );
        let near = Reason::NearThreshold {
            criterion: Criterion::Buyers,
            value: 16,
            limit: 15,
        };
        assert_eq!(
            near.to_string(),
            "acheteurs distincts sur 5 min : 16, proche de la limite (15)"
        );
    }

    #[test]
    fn hundredths_are_written_without_useless_zeros() {
        for (value, text) in [(0, "0"), (5, "0,05"), (250, "2,5"), (10_000, "100")] {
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
            "rejetés par les filtres : 75 % (4 tokens analysés)"
        );
        assert_eq!(
            text(ReputationMeasure::AverageScore, Some(60), 3),
            "score moyen : 60 sur 100 (3 tokens notés)"
        );
        assert_eq!(
            text(ReputationMeasure::EarlySales, None, 2),
            "plus de la moitié revendue en quelques minutes : pas assez de recul (2 sur 3 tokens)"
        );
    }

    #[test]
    fn a_risk_a_positive_and_a_missing_measure_are_sentences() {
        let authority = Risk::ActiveAuthority {
            mint: true,
            freeze: false,
        };
        assert_eq!(
            authority.to_string(),
            "le créateur peut encore créer des tokens"
        );
        let volume = Positive {
            factor: Factor::Volume,
            value: 12_300_000_000,
            grade_bps: 9_000,
        };
        assert_eq!(volume.to_string(), "volume sur 5 min : 12,3 SOL");
        let missing = MissingData {
            factor: Factor::RoundTrips,
            absence: Absence::NotObserved,
        };
        assert_eq!(
            missing.to_string(),
            "part du volume en allers-retours : non mesuré"
        );
    }
}
