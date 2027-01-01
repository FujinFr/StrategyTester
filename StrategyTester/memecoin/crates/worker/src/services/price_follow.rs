//! What became of the price of a token after its final verdict.
//!
//! ```text
//!  final verdict ── 1 min ── 5 min ── 1 h ── 24 h
//!    start price      │        │       │       └─ each one read once, soon after its time:
//!                     └────────┴───────┴──────────  measured · graduated · missing
//! ```
//!
//! Nothing is invented: a price read too late, or not at all, is missing. A graduated token trades elsewhere, where
//! its price is not read: it is counted apart, because it is often a winner.

use memecoin_core::{CurveState, Status};

use super::Assessment;

/// When the price is read again.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Horizon {
    /// Seconds after the final verdict.
    pub secs: u64,
    /// How late it can be read and still be called a price at that time.
    pub tolerance_secs: u64,
}

const fn horizon(secs: u64, tolerance_secs: u64) -> Horizon {
    Horizon {
        secs,
        tolerance_secs,
    }
}

/// Nearest first. Mirror of `RETURN_HORIZONS_SECS` (`api/src/interfaces/memecoin.types.ts`).
pub const HORIZONS: [Horizon; 4] = [
    horizon(60, 45),
    horizon(5 * 60, 60),
    horizon(60 * 60, 5 * 60),
    horizon(24 * 60 * 60, 60 * 60),
];

/// The price of a token at its final verdict.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PriceStart {
    pub mint: String,
    /// Address of its bonding curve.
    pub curve: String,
    pub status: Status,
    /// Unix seconds.
    pub at: u64,
    pub state: CurveState,
}

impl PriceStart {
    /// `None` before the final verdict, and for a token without a price then: curve unknown, or already graduated.
    pub fn new(assessment: &Assessment, curve: &str) -> Option<Self> {
        let state: CurveState = assessment.observation.curve?.value;
        if !assessment.is_final || state.complete {
            return None;
        }
        Some(Self {
            mint: assessment.mint.clone(),
            curve: curve.to_owned(),
            status: assessment.filters.status,
            at: assessment.at,
            state,
        })
    }
}

/// What was found at one horizon.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    /// Change of the price since the verdict, in basis points, before any fee.
    Measured(i64),
    Graduated,
    Missing,
}

/// What to do with a followed token now.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    /// The next horizon is not reached, or there is none left.
    Wait,
    /// Known without reading the curve.
    Known(Outcome),
    Read,
}

/// A token whose price is followed. Its outcomes come in the order of [`HORIZONS`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Followed {
    /// Unix seconds.
    pub started_at: u64,
    pub start: CurveState,
    pub outcomes: Vec<Outcome>,
}

impl Followed {
    pub fn step(&self, now: u64) -> Step {
        let Some(horizon) = HORIZONS.get(self.outcomes.len()) else {
            return Step::Wait;
        };
        let due: u64 = self.started_at.saturating_add(horizon.secs);
        if now < due {
            Step::Wait
        } else if self.outcomes.contains(&Outcome::Graduated) {
            Step::Known(Outcome::Graduated) // for good
        } else if now > due.saturating_add(horizon.tolerance_secs) {
            Step::Known(Outcome::Missing)
        } else {
            Step::Read
        }
    }

    /// What a curve just read says. `None`: there is no such curve any more.
    pub fn outcome(&self, curve: Option<CurveState>) -> Outcome {
        match curve {
            None => Outcome::Missing,
            Some(curve) if curve.complete => Outcome::Graduated,
            Some(curve) => self
                .start
                .price_change_bps(&curve)
                .map_or(Outcome::Missing, Outcome::Measured),
        }
    }

    /// When the next horizon is reached, in Unix seconds; `None` after the last one.
    pub fn next_due(&self) -> Option<u64> {
        let horizon = HORIZONS.get(self.outcomes.len())?;
        Some(self.started_at.saturating_add(horizon.secs))
    }
}

#[cfg(test)]
mod tests {
    use memecoin_core::{Measured, TokenObservation};

    use super::*;
    use crate::services::Rules;

    const START: u64 = 1_800_000_000;

    fn curve(virtual_sol_reserves: u64, complete: bool) -> CurveState {
        CurveState {
            virtual_sol_reserves,
            virtual_token_reserves: 1_000,
            real_sol_reserves: 0,
            real_token_reserves: 0,
            complete,
        }
    }

    fn followed(outcomes: &[Outcome]) -> Followed {
        Followed {
            started_at: START,
            start: curve(30, false),
            outcomes: outcomes.to_vec(),
        }
    }

    #[test]
    fn a_price_is_read_at_its_time_or_soon_after() {
        let token = followed(&[]);
        for (after, step) in [
            (59, Step::Wait),
            (60, Step::Read),
            (105, Step::Read),
            (106, Step::Known(Outcome::Missing)),
        ] {
            assert_eq!(token.step(START + after), step, "after {after} s");
        }
        assert_eq!(token.next_due(), Some(START + 60));
    }

    #[test]
    fn horizons_follow_each_other_until_the_last() {
        let mut token = followed(&[]);
        for horizon in HORIZONS {
            assert_eq!(token.next_due(), Some(START + horizon.secs));
            assert_eq!(token.step(START + horizon.secs), Step::Read);
            token.outcomes.push(Outcome::Measured(0));
            assert_eq!(token.step(START + horizon.secs), Step::Wait);
        }
        assert_eq!(token.next_due(), None);
        assert_eq!(token.step(u64::MAX), Step::Wait);
    }

    #[test]
    fn a_graduated_token_is_not_read_again_but_waits_for_its_time() {
        let token = followed(&[Outcome::Missing, Outcome::Graduated]);
        assert_eq!(token.step(START + 400), Step::Wait);
        let known = Step::Known(Outcome::Graduated);
        assert_eq!(token.step(START + 3_600), known);
        assert_eq!(token.step(START + 90_000), known, "late, still true");
    }

    #[test]
    fn a_curve_that_says_nothing_is_missing_never_zero() {
        let token = followed(&[]);
        assert_eq!(
            token.outcome(Some(curve(45, false))),
            Outcome::Measured(5_000)
        );
        assert_eq!(token.outcome(Some(curve(99, true))), Outcome::Graduated);
        assert_eq!(token.outcome(Some(curve(0, false))), Outcome::Missing);
        assert_eq!(token.outcome(None), Outcome::Missing);
    }

    #[test]
    fn only_a_final_verdict_with_a_price_starts_a_follow_up() {
        let start = |state: Option<CurveState>, is_final| {
            let observation = TokenObservation {
                created_at: Some(START - 190),
                curve: state.map(|value| Measured {
                    value,
                    observed_at: START,
                }),
                ..TokenObservation::default()
            };
            let verdict = Rules::default().judge("M".into(), observation, START, is_final);
            PriceStart::new(&verdict, "C")
        };
        let found = start(Some(curve(30, false)), true).unwrap();
        assert_eq!(
            (found.mint.as_str(), found.curve.as_str(), found.at),
            ("M", "C", START)
        );
        assert_eq!(found.status, Status::Rejected);
        assert_eq!(start(Some(curve(30, false)), false), None);
        assert_eq!(start(Some(curve(30, true)), true), None);
        assert_eq!(start(None, true), None);
    }
}
