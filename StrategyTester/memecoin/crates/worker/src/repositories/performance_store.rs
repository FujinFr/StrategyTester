//! Reads every simulated position and writes one report per strategy in `paperperformances`.

use std::collections::HashMap;
use std::num::NonZeroU64;

use chrono::{DateTime, Utc};
use futures_util::TryStreamExt;
use memecoin_core::{Performance, PositionResult, summarize};
use mongodb::bson::{self, Document, doc};
use mongodb::{Collection, Cursor, Database};
use tracing::warn;

use super::{PAPER_PERFORMANCES_COLLECTION, PAPER_POSITIONS_COLLECTION, PaperStoreError};
use crate::models::{PaperPerformanceDoc, PaperStrategy, PositionResultDoc};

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

    /// Computes the results of every strategy from the stored positions, and replaces their reports.
    pub async fn refresh(
        &self,
        initial_capital_lamports: NonZeroU64,
        now: DateTime<Utc>,
    ) -> Result<Vec<PaperPerformanceDoc>, PaperStoreError> {
        let positions: HashMap<PaperStrategy, Positions> = self.positions().await?;
        let mut reports: Vec<PaperPerformanceDoc> = Vec::new();
        for strategy in PaperStrategy::ALL {
            let (read, unreadable): (&[PositionResult], u64) = positions
                .get(&strategy)
                .map_or((&[], 0), |found| (&found.read, found.unreadable));
            let performance: Performance = summarize(read, initial_capital_lamports);
            let report: PaperPerformanceDoc = PaperPerformanceDoc::new(
                strategy,
                &performance,
                initial_capital_lamports,
                unreadable,
                now,
            );
            self.reports
                .replace_one(doc! { "_id": strategy.as_str() }, &report)
                .upsert(true)
                .await?;
            reports.push(report);
        }
        Ok(reports)
    }

    /// Every position that can be read, and how many cannot: one bad document must not hide the
    /// results of all the others.
    async fn positions(&self) -> Result<HashMap<PaperStrategy, Positions>, PaperStoreError> {
        let mut stored: Cursor<Document> = self
            .positions
            .find(doc! {})
            .projection(doc! {
                "strategy": 1, "status": 1, "openedAt": 1, "closedAt": 1,
                "entrySolLamports": 1, "exitSolLamports": 1, "unevaluableReason": 1,
            })
            .await?;
        let mut positions: HashMap<PaperStrategy, Positions> = HashMap::new();
        let mut is_warned: bool = false;
        while let Some(document) = stored.try_next().await? {
            let of_its_strategy: &mut Positions =
                positions.entry(strategy_of(&document)).or_default();
            match read_position(document) {
                Ok(position) => of_its_strategy.read.push(position),
                Err(why) => {
                    of_its_strategy.unreadable += 1;
                    // One line per report, not one per document: the count says how many.
                    if !is_warned {
                        warn!(%why, "first position left out of the results");
                        is_warned = true;
                    }
                }
            }
        }
        Ok(positions)
    }
}

/// The positions of one strategy.
#[derive(Debug, Default)]
struct Positions {
    read: Vec<PositionResult>,
    unreadable: u64,
}

/// Read apart from the rest of the document, so that an unreadable one is counted where it belongs.
/// A strategy this worker does not know is counted as unreadable in the baseline.
fn strategy_of(document: &Document) -> PaperStrategy {
    document
        .get("strategy")
        .and_then(|name| bson::from_bson(name.clone()).ok())
        .unwrap_or_default()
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
