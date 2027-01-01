//! Mirrors of `memecoin/api/src/modules/paper/entities/` (collections `paperpositions` and
//! `papertrades`). A field change there means a change here, and the other way round.

use memecoin_core::{ExitReason, Fill, Unevaluable};
use mongodb::bson::{self, Decimal128, oid::ObjectId};
use serde::{Deserialize, Serialize};

use super::curve_snapshot::u64_to_decimal128;

/// Which of the simulated portfolios a position belongs to. Each has its own results.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PaperStrategy {
    /// Buys every new token. Also what a position without the field is: it was the only strategy.
    #[default]
    Baseline,
    /// Buys the tokens the filters approve, once each.
    Filtered,
}

impl PaperStrategy {
    pub const ALL: [PaperStrategy; 2] = [PaperStrategy::Baseline, PaperStrategy::Filtered];

    /// As stored in `paperpositions.strategy`; also the `_id` of its report.
    pub fn as_str(self) -> &'static str {
        match self {
            PaperStrategy::Baseline => "baseline",
            PaperStrategy::Filtered => "filtered",
        }
    }
}

/// The part of a `paperpositions` document written when the position opens. The fields of the end
/// (`closedAt`, `exitSolLamports`, `exitReason`, `unevaluableReason`) are absent until then.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperPositionDoc {
    pub mint: String,
    #[serde(default)]
    pub strategy: PaperStrategy,
    pub signal_at: bson::DateTime,
    pub opened_at: bson::DateTime,
    pub entry_sol_lamports: Decimal128,
    pub tokens_qty: Decimal128,
    pub decision_reasons: Vec<String>,
}

impl PaperPositionDoc {
    pub fn new(
        mint: &str,
        strategy: PaperStrategy,
        signal_at: u64,
        entry: &Fill,
        decision_reasons: &[String],
    ) -> Self {
        Self {
            mint: mint.to_owned(),
            strategy,
            signal_at: date_from_secs(signal_at),
            opened_at: date_from_secs(entry.at),
            entry_sol_lamports: u64_to_decimal128(entry.sol_lamports),
            tokens_qty: u64_to_decimal128(entry.tokens),
            decision_reasons: decision_reasons.to_vec(),
        }
    }
}

/// One document of `papertrades`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperTradeDoc {
    pub position_id: ObjectId,
    pub side: TradeSide,
    pub at: bson::DateTime,
    pub sol_lamports: Decimal128,
    pub tokens: Decimal128,
    pub curve_snapshot_at: bson::DateTime,
    pub reasons: Vec<String>,
}

impl PaperTradeDoc {
    pub fn new(position_id: ObjectId, side: TradeSide, fill: &Fill, reasons: Vec<String>) -> Self {
        Self {
            position_id,
            side,
            at: date_from_secs(fill.at),
            sol_lamports: u64_to_decimal128(fill.sol_lamports),
            tokens: u64_to_decimal128(fill.tokens),
            curve_snapshot_at: date_from_secs(fill.curve_at),
            reasons,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TradeSide {
    Buy,
    Sell,
}

impl TradeSide {
    pub fn as_str(self) -> &'static str {
        match self {
            TradeSide::Buy => "buy",
            TradeSide::Sell => "sell",
        }
    }
}

/// The API's `exitReason` of a closed position.
pub(crate) fn exit_reason_name(reason: ExitReason) -> &'static str {
    match reason {
        ExitReason::TakeProfit => "takeProfit",
        ExitReason::StopLoss => "stopLoss",
        ExitReason::MaxDuration => "maxDuration",
    }
}

/// The API's `unevaluableReason`.
pub(crate) fn unevaluable_name(reason: Unevaluable) -> &'static str {
    match reason {
        Unevaluable::NoCurve { .. } => "noCurve",
        Unevaluable::StaleCurve { .. } => "staleCurve",
        Unevaluable::CurveComplete { .. } => "curveComplete",
        Unevaluable::Unpriceable { .. } => "unpriceable",
        Unevaluable::UnsortedSnapshots => "unsortedSnapshots",
    }
}

/// Unix seconds → BSON date (milliseconds). A value past the year 292 million is capped.
pub(crate) fn date_from_secs(secs: u64) -> bson::DateTime {
    bson::DateTime::from_millis(i64::try_from(secs.saturating_mul(1_000)).unwrap_or(i64::MAX))
}

/// BSON date → Unix seconds; `None` before 1970.
pub(crate) fn secs_from_date(date: bson::DateTime) -> Option<u64> {
    Some(u64::try_from(date.timestamp_millis()).ok()? / 1_000)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fill() -> Fill {
        Fill {
            at: 1_800_000_005,
            curve_at: 1_800_000_003,
            sol_lamports: 100_000_000,
            tokens: u64::MAX,
            curve_lamports: 98_000_000,
        }
    }

    fn keys(document: &bson::Document) -> Vec<&str> {
        let mut keys: Vec<&str> = document.keys().map(String::as_str).collect();
        keys.sort_unstable();
        keys
    }

    #[test]
    fn a_position_has_the_entity_field_names_and_values() {
        let position = PaperPositionDoc::new(
            "M",
            PaperStrategy::Filtered,
            1_800_000_000,
            &fill(),
            &["new token".into()],
        );
        let doc = bson::to_document(&position).unwrap();
        assert_eq!(
            keys(&doc),
            [
                "decisionReasons",
                "entrySolLamports",
                "mint",
                "openedAt",
                "signalAt",
                "strategy",
                "tokensQty"
            ]
        );
        let millis = |key: &str| doc.get_datetime(key).unwrap().timestamp_millis();
        assert_eq!(millis("signalAt"), 1_800_000_000_000);
        assert_eq!(millis("openedAt"), 1_800_000_005_000);
        assert_eq!(position.tokens_qty.to_string(), u64::MAX.to_string());
        for strategy in PaperStrategy::ALL {
            assert_eq!(
                bson::to_bson(&strategy).unwrap().as_str(),
                Some(strategy.as_str())
            );
        }
        let mut before_the_field: bson::Document = doc;
        before_the_field.remove("strategy");
        let read: PaperPositionDoc = bson::from_document(before_the_field).unwrap();
        assert_eq!(read.strategy, PaperStrategy::Baseline);
    }

    #[test]
    fn a_trade_has_the_entity_field_names_and_values() {
        let trade = PaperTradeDoc::new(ObjectId::new(), TradeSide::Sell, &fill(), vec![]);
        let doc = bson::to_document(&trade).unwrap();
        assert_eq!(
            keys(&doc),
            [
                "at",
                "curveSnapshotAt",
                "positionId",
                "reasons",
                "side",
                "solLamports",
                "tokens"
            ]
        );
        let millis = |key: &str| doc.get_datetime(key).unwrap().timestamp_millis();
        assert_eq!(millis("at"), 1_800_000_005_000);
        assert_eq!(millis("curveSnapshotAt"), 1_800_000_003_000);
        for side in [TradeSide::Buy, TradeSide::Sell] {
            assert_eq!(bson::to_bson(&side).unwrap().as_str(), Some(side.as_str()));
        }
    }

    #[test]
    fn a_date_too_far_is_capped_instead_of_wrapping() {
        assert_eq!(date_from_secs(u64::MAX).timestamp_millis(), i64::MAX);
    }
}
