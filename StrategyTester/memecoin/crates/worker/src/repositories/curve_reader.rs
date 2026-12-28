//! Reads the curve snapshots of one token, as the paper simulation wants them.

use futures_util::TryStreamExt;
use memecoin_core::CurvePoint;
use mongodb::bson::{DateTime, Document, doc};
use mongodb::{Collection, Database};

use super::{PaperStoreError, SNAPSHOTS_COLLECTION, TOKENS_COLLECTION};
use crate::models::{CurveSnapshotDoc, date_from_secs};

#[derive(Debug, Clone)]
pub struct MongoCurveReader {
    snapshots: Collection<CurveSnapshotDoc>,
    tokens: Collection<Document>,
}

impl MongoCurveReader {
    pub fn new(database: &Database) -> Self {
        Self {
            snapshots: database.collection(SNAPSHOTS_COLLECTION),
            tokens: database.collection(TOKENS_COLLECTION),
        }
    }

    /// The points of `mint` with `from <= at <= to` (Unix seconds, see
    /// [`CurveSnapshotDoc::curve_point`]), oldest first. Empty for an unknown mint. A snapshot that
    /// cannot be read is an error: skipping it would simulate on a hole nobody sees.
    ///
    /// The entry is priced on the latest snapshot before it, which may be older than the signal:
    /// pass `from <= signal_at + latency_secs - max_curve_age_secs`, or a priceable entry is lost.
    /// Everything is loaded in memory: the caller keeps the window to one position's life.
    pub async fn points(
        &self,
        mint: &str,
        from: u64,
        to: u64,
    ) -> Result<Vec<CurvePoint>, PaperStoreError> {
        let token: Option<Document> = self
            .tokens
            .find_one(doc! { "mint": mint })
            .projection(doc! { "_id": 1 })
            .await?;
        let Some(token_id) = token.and_then(|token| token.get_object_id("_id").ok()) else {
            return Ok(Vec::new());
        };
        // `at` is rounded up: the second `from` starts just after `from - 1`.
        let after: DateTime = date_from_secs(from.saturating_sub(1));
        let snapshots: Vec<CurveSnapshotDoc> = self
            .snapshots
            .find(doc! {
                "token": token_id,
                "capturedAt": { "$gt": after, "$lte": date_from_secs(to) },
            })
            .sort(doc! { "capturedAt": 1 })
            .await?
            .try_collect()
            .await?;
        snapshots
            .iter()
            .map(|snapshot| {
                snapshot.curve_point().ok_or_else(|| {
                    PaperStoreError::Rejected(format!(
                        "unreadable curve snapshot of {mint} at {}",
                        snapshot.captured_at
                    ))
                })
            })
            .collect()
    }
}
