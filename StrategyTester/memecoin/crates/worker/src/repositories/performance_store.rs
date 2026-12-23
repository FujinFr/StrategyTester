//! Reads every simulated position and writes the one report of `paperperformances`.

use std::num::NonZeroU64;

use chrono::{DateTime, Utc};
use futures_util::TryStreamExt;
use memecoin_core::{Performance, PositionResult, summarize};
use mongodb::bson::{self, Document, doc};
use mongodb::{Collection, Database};
use tracing::warn;

use super::{PAPER_PERFORMANCES_COLLECTION, PAPER_POSITIONS_COLLECTION, PaperStoreError};
use crate::models::{ALL_POSITIONS, PaperPerformanceDoc, PositionResultDoc};

#[derive(Debug, Clone)]
pub struct MongoPerformanceStore {
    positions: Collection<Document>,
    reports: Collection<PaperPerformanceDoc>,
}

impl MongoPerformanceStore {
    pub fn new(database: &Database) -> Self {
        Self {
            positions: database.collection(PAPER_POSITIONS_COLLECTION),
            reports: database.collection(PAPER_PERFORMANCES_COLLECTION),
        }
    }

    /// Computes the results of all the stored positions and replaces the report.
    pub async fn refresh(
        &self,
        initial_capital_lamports: NonZeroU64,
        now: DateTime<Utc>,
    ) -> Result<PaperPerformanceDoc, PaperStoreError> {
        let (positions, unreadable): (Vec<PositionResult>, u64) = self.positions().await?;
        let performance: Performance = summarize(&positions, initial_capital_lamports);
        let report =
            PaperPerformanceDoc::new(&performance, initial_capital_lamports, unreadable, now);
        self.reports
            .replace_one(doc! { "_id": ALL_POSITIONS }, &report)
            .upsert(true)
            .await?;
        Ok(report)
    }

    /// Every position that can be read, and how many cannot: one bad document must not hide the
    /// results of all the others.
    async fn positions(&self) -> Result<(Vec<PositionResult>, u64), PaperStoreError> {
        let mut stored = self
            .positions
            .find(doc! {})
            .projection(doc! {
                "status": 1, "openedAt": 1, "closedAt": 1,
                "entrySolLamports": 1, "exitSolLamports": 1, "unevaluableReason": 1,
            })
            .await?;
        let mut positions: Vec<PositionResult> = Vec::new();
        let mut unreadable: u64 = 0;
        while let Some(document) = stored.try_next().await? {
            match read_position(document) {
                Ok(position) => positions.push(position),
                Err(why) => {
                    // One line per report, not one per document: the count says how many.
                    if unreadable == 0 {
                        warn!(%why, "first position left out of the results");
                    }
                    unreadable += 1;
                }
            }
        }
        Ok((positions, unreadable))
    }
}

/// The result of a stored position, or which document cannot be used and why.
fn read_position(document: Document) -> Result<PositionResult, String> {
    let id: String = document
        .get("_id")
        .map_or_else(String::new, |id| id.to_string());
    bson::from_document::<PositionResultDoc>(document)
        .map_err(|e| format!("{id}: {e}"))?
        .result()
        .ok_or_else(|| format!("{id}: unexpected status, reason, date or amount"))
}
