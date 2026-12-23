//! Mirror of `memecoin/api/src/modules/tokens/entities/token-assessment.entity.ts`
//! (collection `tokenassessments`): the latest verdict on a token.
//!
//! The reasons are sentences written by the core, as in `tweetverifications`; the numbers are kept
//! apart, for the application to sort and draw.

use memecoin_core::score::RiskLevel;
use memecoin_core::{ConfidenceLevel, Measured, Score, ScoreReport, Status, SubScore};
use mongodb::bson::{self, Decimal128};
use serde::{Deserialize, Serialize};

use super::curve_snapshot::u64_to_decimal128;
use super::paper::date_from_secs;
use super::token::TokenStatus;
use crate::services::Assessment;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenAssessmentDoc {
    pub mint: String,
    pub evaluated_at: bson::DateTime,
    pub is_final: bool,
    pub status: TokenStatus,
    pub reasons: Vec<String>,
    /// `None`: a token the filters stopped is not scored.
    pub score: Option<ScoreDoc>,
    pub measures: MeasuresDoc,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreDoc {
    pub total: i64,
    /// Before the cap of a critical risk.
    pub uncapped_total: i64,
    pub security: SubScoreDoc,
    pub exit: SubScoreDoc,
    pub activity: SubScoreDoc,
    pub distribution: SubScoreDoc,
    pub positives: Vec<String>,
    pub risks: Vec<RiskDoc>,
    pub missing: Vec<String>,
    /// `low`, `medium` or `high`.
    pub confidence: String,
    pub coverage_bps: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct SubScoreDoc {
    pub points: i64,
    pub max: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiskDoc {
    pub text: String,
    pub is_critical: bool,
}

/// `None`: not measured. The windows are 5 minutes long.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeasuresDoc {
    pub real_sol_lamports: Option<Decimal128>,
    pub volume_lamports: Option<Decimal128>,
    pub trades: Option<i64>,
    pub distinct_buyers: Option<i64>,
    pub distinct_sellers: Option<i64>,
    pub creator_share_bps: Option<i64>,
    pub creator_sold_bps: Option<i64>,
    pub early_buy_share_bps: Option<i64>,
    pub top10_share_bps: Option<i64>,
    pub round_trip_share_bps: Option<i64>,
}

impl TokenAssessmentDoc {
    pub fn new(assessment: &Assessment) -> Self {
        let filters = &assessment.filters;
        Self {
            mint: assessment.mint.clone(),
            evaluated_at: date_from_secs(assessment.at),
            is_final: assessment.is_final,
            status: status_name(filters.status),
            reasons: sentences(&filters.reasons),
            score: match &assessment.score {
                ScoreReport::Scored(score) => Some(ScoreDoc::new(score)),
                ScoreReport::NotScored(_) => None,
            },
            measures: MeasuresDoc::new(assessment),
        }
    }
}

impl ScoreDoc {
    fn new(score: &Score) -> Self {
        let sub_scores = &score.sub_scores;
        Self {
            total: score.total.into(),
            uncapped_total: score.uncapped_total.into(),
            security: sub_scores.security.into(),
            exit: sub_scores.exit.into(),
            activity: sub_scores.activity.into(),
            distribution: sub_scores.distribution.into(),
            positives: sentences(&score.positives),
            risks: score
                .risks
                .iter()
                .map(|risk| RiskDoc {
                    text: risk.to_string(),
                    is_critical: risk.level() == RiskLevel::Critical,
                })
                .collect(),
            missing: sentences(&score.missing),
            confidence: confidence_name(score.confidence.level).to_owned(),
            coverage_bps: score.confidence.coverage_bps.into(),
        }
    }
}

impl MeasuresDoc {
    fn new(assessment: &Assessment) -> Self {
        let seen = &assessment.observation;
        Self {
            real_sol_lamports: seen
                .curve
                .map(|curve| u64_to_decimal128(curve.value.real_sol_reserves)),
            volume_lamports: seen
                .volume_5m_lamports
                .map(|volume| u64_to_decimal128(volume.value)),
            trades: number(seen.trades_5m),
            distinct_buyers: number(seen.distinct_buyers_5m),
            distinct_sellers: number(seen.distinct_sellers_5m),
            creator_share_bps: number(seen.creator_share_bps),
            creator_sold_bps: number(seen.creator_sold_bps),
            early_buy_share_bps: number(seen.early_buy_share_bps),
            top10_share_bps: number(seen.top10_share_bps),
            round_trip_share_bps: number(seen.round_trip_share_bps),
        }
    }
}

impl From<SubScore> for SubScoreDoc {
    fn from(sub_score: SubScore) -> Self {
        Self {
            points: sub_score.points.into(),
            max: sub_score.max.into(),
        }
    }
}

fn number(measure: Option<Measured<u32>>) -> Option<i64> {
    measure.map(|measure| measure.value.into())
}

fn sentences(items: &[impl ToString]) -> Vec<String> {
    items.iter().map(ToString::to_string).collect()
}

fn status_name(status: Status) -> TokenStatus {
    match status {
        Status::EligiblePaper => TokenStatus::PaperEligible,
        Status::Watched => TokenStatus::Watched,
        Status::Quarantine => TokenStatus::Quarantined,
        Status::Rejected => TokenStatus::Rejected,
    }
}

fn confidence_name(level: ConfidenceLevel) -> &'static str {
    match level {
        ConfidenceLevel::Low => "low",
        ConfidenceLevel::Medium => "medium",
        ConfidenceLevel::High => "high",
    }
}

#[cfg(test)]
mod tests {
    use memecoin_core::{Authorities, CurveState, TokenObservation};

    use super::*;
    use crate::services::Rules;

    const NOW: u64 = 1_800_000_190;

    fn measured<T>(value: T) -> Option<Measured<T>> {
        Some(Measured {
            value,
            observed_at: NOW,
        })
    }

    /// Everything is good: 20 SOL deposited, many buyers, nobody holds much.
    fn healthy() -> TokenObservation {
        TokenObservation {
            created_at: Some(NOW - 190),
            curve: measured(CurveState {
                virtual_sol_reserves: 50_000_000_000,
                virtual_token_reserves: 643_800_000_000_000,
                real_sol_reserves: 20_000_000_000,
                real_token_reserves: 363_900_000_000_000,
                complete: false,
            }),
            distinct_buyers_5m: measured(80),
            creator_share_bps: measured(100),
            early_buy_share_bps: measured(300),
            top10_share_bps: measured(1_500),
            creator_sold_bps: measured(0),
            authorities: measured(Authorities {
                mint_active: false,
                freeze_active: false,
            }),
            volume_5m_lamports: measured(40_000_000_000),
            trades_5m: measured(150),
            distinct_sellers_5m: measured(20),
            round_trip_share_bps: measured(500),
        }
    }

    fn doc(observation: TokenObservation) -> TokenAssessmentDoc {
        let verdict = Rules::default().judge("M".into(), observation, NOW, true);
        TokenAssessmentDoc::new(&verdict)
    }

    #[test]
    fn a_good_token_is_scored() {
        let doc = doc(healthy());
        assert_eq!(doc.status, TokenStatus::PaperEligible, "{:?}", doc.reasons);
        assert_eq!(doc.evaluated_at.timestamp_millis(), 1_800_000_190_000);
        let score = doc.score.unwrap();
        let parts = [
            score.security,
            score.exit,
            score.activity,
            score.distribution,
        ];
        assert_eq!(parts.iter().map(|part| part.max).sum::<i64>(), 100);
        assert_eq!(
            parts.iter().map(|part| part.points).sum::<i64>(),
            score.total
        );
        assert_eq!(
            (score.confidence.as_str(), score.coverage_bps),
            ("high", 10_000)
        );
        assert_eq!(doc.measures.distinct_buyers, Some(80));
        assert_eq!(
            doc.measures.real_sol_lamports.unwrap().to_string(),
            "20000000000"
        );
    }

    #[test]
    fn a_stopped_token_has_reasons_and_no_score() {
        let doc = doc(TokenObservation {
            creator_share_bps: measured(3_000),
            round_trip_share_bps: None,
            ..healthy()
        });
        assert_eq!(doc.status, TokenStatus::Rejected);
        assert_eq!(doc.reasons, ["part du créateur : 30 % (10 % au plus)"]);
        assert_eq!(doc.score, None);
        assert_eq!(doc.measures.round_trip_share_bps, None);
    }
}
