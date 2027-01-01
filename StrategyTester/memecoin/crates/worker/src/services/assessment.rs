//! The verdict on a token: its measures through the filters, then the score.

use memecoin_core::{
    CurveState, EARLY_SALE_BPS, FilterReport, Measured, ScoreReport, Status, TokenObservation,
    ValidConfig, ValidScoreConfig, evaluate, score,
};

/// The verdict on a token at one instant.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Assessment {
    pub mint: String,
    /// Unix seconds.
    pub at: u64,
    /// No other one will follow for this token.
    pub is_final: bool,
    /// What is still known at `at`: the reasons and the score say which measures were too old.
    pub observation: TokenObservation,
    pub filters: FilterReport,
    pub score: ScoreReport,
}

/// The thresholds of the filters and the scales of the score.
#[derive(Debug, Clone, Default)]
pub struct Rules {
    filters: ValidConfig,
    score: ValidScoreConfig,
}

impl Rules {
    pub fn judge(
        &self,
        mint: String,
        observation: TokenObservation,
        now: u64,
        is_final: bool,
    ) -> Assessment {
        let filters: FilterReport = evaluate(&observation, &self.filters, now);
        let score: ScoreReport = score(&observation, &filters, &self.score, now);
        Assessment {
            mint,
            at: now,
            is_final,
            observation: self.still_known(observation, now),
            filters,
            score,
        }
    }

    /// An old measure kept without its date would read as the current one: a creator who sold
    /// everything since would be stored as having sold nothing. Too old is thus not measured, except
    /// an early sale already seen, which nothing undoes.
    fn still_known(&self, observation: TokenObservation, now: u64) -> TokenObservation {
        let known: TokenObservation =
            observation.without_stale(now, self.filters.max_data_age_secs);
        TokenObservation {
            creator_sold_bps: known.creator_sold_bps.or(observation
                .creator_sold_bps
                .filter(|sold| sold.value > EARLY_SALE_BPS)),
            ..known
        }
    }

    /// The curve dated `now`, when it is enough to reject the token (too little SOL, finished): its
    /// trades, which are not free, would not change that. The curve is only heard of when it moves,
    /// so an old state is most likely still true: enough to reject, never to approve.
    pub fn rejecting_curve(
        &self,
        created_at: u64,
        curve: Measured<CurveState>,
        now: u64,
    ) -> Option<Measured<CurveState>> {
        let curve = Some(Measured {
            observed_at: now,
            ..curve
        });
        let observation = TokenObservation {
            created_at: Some(created_at),
            curve,
            ..TokenObservation::default()
        };
        let report: FilterReport = evaluate(&observation, &self.filters, now);
        curve.filter(|_| report.status == Status::Rejected)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_800_000_070;

    /// A curve in which `sol` SOL were deposited, without fees.
    fn curve(sol: u64) -> Measured<CurveState> {
        let lamports = (30 + sol) * 1_000_000_000;
        let tokens =
            u64::try_from(30_000_000_000_u128 * 1_073_000_000_000_000 / u128::from(lamports))
                .unwrap();
        let value = CurveState {
            virtual_sol_reserves: lamports,
            virtual_token_reserves: tokens,
            real_sol_reserves: sol * 1_000_000_000,
            real_token_reserves: tokens - 279_900_000_000_000,
            complete: false,
        };
        Measured {
            value,
            observed_at: NOW - 65,
        }
    }

    #[test]
    fn an_old_curve_is_enough_to_reject() {
        let rules = Rules::default();
        let rejecting = |created_at, sol| rules.rejecting_curve(created_at, curve(sol), NOW);
        assert_eq!(rejecting(NOW - 70, 1).unwrap().observed_at, NOW, "1 SOL");
        assert_eq!(rejecting(NOW - 70, 10), None);
        assert!(rejecting(NOW - 5, 10).is_some(), "too young");
    }

    #[test]
    fn a_verdict_keeps_only_what_is_still_known() {
        let seen = |value, age| {
            Some(Measured {
                value,
                observed_at: NOW - age,
            })
        };
        let judged = |sold, age| {
            let observation = TokenObservation {
                created_at: Some(NOW - 180),
                curve: Some(curve(3)),
                creator_share_bps: seen(500, age),
                creator_sold_bps: seen(sold, age),
                ..TokenObservation::default()
            };
            Rules::default()
                .judge("M".into(), observation, NOW, true)
                .observation
        };
        let fresh = judged(0, 60);
        assert_eq!(fresh.creator_sold_bps, seen(0, 60));
        assert_eq!(fresh.creator_share_bps, seen(500, 60));

        let stale = judged(0, 61);
        assert_eq!(stale.creator_sold_bps, None, "may have sold since");
        assert_eq!(stale.creator_share_bps, None);
        assert_eq!(
            stale.curve,
            Some(curve(3)),
            "65 s old, but nothing moved it"
        );

        assert_eq!(judged(5_000, 61).creator_sold_bps, None);
        assert_eq!(judged(5_001, 61).creator_sold_bps, seen(5_001, 61));
    }

    #[test]
    fn a_curve_alone_gives_no_green_light() {
        let observation = TokenObservation {
            created_at: Some(NOW - 70),
            curve: Some(curve(10)),
            ..TokenObservation::default()
        };
        let verdict = Rules::default().judge("M".into(), observation, NOW, true);
        assert_eq!(verdict.filters.status, Status::Quarantine);
        assert!(matches!(verdict.score, ScoreReport::NotScored(_)));
    }
}
