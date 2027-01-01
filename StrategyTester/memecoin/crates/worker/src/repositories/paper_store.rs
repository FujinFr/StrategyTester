//! Writes simulated positions into `paperpositions` and `papertrades`. No transaction is ever sent:
//! these are the results of a simulation.
//!
//! ```text
//!  save(signal, outcome)
//!    ├─ Pending ► NotYet, no entry ► NeverBought: nothing to store
//!    ├─ 1. position, `open`                 upsert on { mint, signalAt }, `$setOnInsert`
//!    ├─ 2. buy, then sell when there is one upsert on { positionId, side }, `$setOnInsert`
//!    └─ 3. `closed` / `unevaluable`         only from `open`
//! ```
//!
//! Every step can be repeated, and the final status is written last: after a crash the position is
//! still `open`, and saving it again completes it. A final status never changes afterwards.

use futures_util::TryStreamExt;
use memecoin_core::{CurvePoint, Fill, PaperOutcome};
use mongodb::bson::{self, Document, doc, oid::ObjectId};
use mongodb::error::ErrorKind;
use mongodb::options::ReturnDocument;
use mongodb::results::UpdateResult;
use mongodb::{Collection, Database};
use thiserror::Error;
use tracing::error;

use super::{MongoCurveReader, PAPER_POSITIONS_COLLECTION, PAPER_TRADES_COLLECTION, PaperStorage};
use crate::models::{
    PaperPositionDoc, PaperStrategy, PaperTradeDoc, TradeSide, date_from_secs, exit_reason_name,
    secs_from_date, u64_to_decimal128, unevaluable_name,
};
use crate::utils::mongo::{is_duplicate_key, is_rejection_of_this_document};

/// What made the system buy. `{ mint, at }` identifies the position: two strategies never buy a token at
/// the same second, the baseline buys it when it appears, the filters 70 s later at the earliest (`FIRST_VERDICT_SECS`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PaperSignal {
    pub mint: String,
    pub strategy: PaperStrategy,
    /// Unix seconds, the `signal_at` given to `simulate`.
    pub at: u64,
    pub reasons: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SaveOutcome {
    /// Not bought yet: nothing is stored, save the signal's next outcome.
    NotYet,
    /// The entry has no price and never will: nothing is stored, the signal can be dropped.
    NeverBought,
    /// The position is stored and still open.
    Open,
    /// The position is stored with its final status, now or by an earlier call.
    Final,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum PaperStoreError {
    /// The database is failing: the same call is worth a retry.
    #[error("the paper store is unavailable: {0}")]
    Unavailable(String),
    /// This document was refused or cannot be read: a retry gives the same answer.
    #[error("the paper store refused a document: {0}")]
    Rejected(String),
    /// The stored entry is not the one of this outcome: the simulation settings or the snapshots
    /// changed since. Mixing both would give a false profit.
    #[error("the stored entry of position {0} differs from the simulated one")]
    EntryChanged(ObjectId),
}

impl From<mongodb::error::Error> for PaperStoreError {
    fn from(error: mongodb::error::Error) -> Self {
        let unreadable: bool = matches!(*error.kind, ErrorKind::BsonDeserialization(_));
        if unreadable || is_rejection_of_this_document(&error) {
            Self::Rejected(error.to_string())
        } else {
            Self::Unavailable(error.to_string())
        }
    }
}

#[derive(Debug, Clone)]
pub struct MongoPaperStore {
    positions: Collection<Document>,
    trades: Collection<PaperTradeDoc>,
    curves: MongoCurveReader,
}

impl MongoPaperStore {
    pub fn new(database: &Database) -> Self {
        Self {
            positions: database.collection(PAPER_POSITIONS_COLLECTION),
            trades: database.collection(PAPER_TRADES_COLLECTION),
            curves: MongoCurveReader::new(database),
        }
    }

    /// Stores what `simulate` returned for `signal`. Safe to repeat, with the same outcome or a
    /// later one.
    pub async fn save(
        &self,
        signal: &PaperSignal,
        outcome: &PaperOutcome,
    ) -> Result<SaveOutcome, PaperStoreError> {
        let Some(entry) = entry_of(outcome) else {
            return Ok(match outcome {
                PaperOutcome::Unevaluable { .. } => SaveOutcome::NeverBought,
                _ => SaveOutcome::NotYet,
            });
        };
        let stored: StoredPosition = self.open(signal, entry).await?;
        if !stored.is_open {
            return Ok(SaveOutcome::Final);
        }
        let buy = PaperTradeDoc::new(stored.id, TradeSide::Buy, entry, signal.reasons.clone());
        self.record_trade(&buy).await?;
        if let PaperOutcome::Closed { exit, reason, .. } = outcome {
            let reasons: Vec<String> = vec![exit_reason_name(*reason).to_owned()];
            let sell = PaperTradeDoc::new(stored.id, TradeSide::Sell, exit, reasons);
            self.record_trade(&sell).await?;
        }
        let Some(end) = final_fields(outcome) else {
            return Ok(SaveOutcome::Open);
        };
        self.positions
            .update_one(
                doc! { "_id": stored.id, "status": "open" },
                doc! { "$set": end },
            )
            .await?;
        Ok(SaveOutcome::Final)
    }

    /// The position of `signal`, created if needed.
    async fn open(
        &self,
        signal: &PaperSignal,
        entry: &Fill,
    ) -> Result<StoredPosition, PaperStoreError> {
        let position = PaperPositionDoc::new(
            &signal.mint,
            signal.strategy,
            signal.at,
            entry,
            &signal.reasons,
        );
        let mut on_insert: Document =
            bson::to_document(&position).map_err(|e| PaperStoreError::Rejected(e.to_string()))?;
        on_insert.insert("status", "open");
        // The filter already puts these two in a created document.
        on_insert.remove("mint");
        on_insert.remove("signalAt");
        let stored: Document = self
            .positions
            .find_one_and_update(
                doc! { "mint": &position.mint, "signalAt": position.signal_at },
                doc! { "$setOnInsert": on_insert },
            )
            .upsert(true)
            .return_document(ReturnDocument::After)
            .await?
            .ok_or_else(|| PaperStoreError::Unavailable("the upsert returned nothing".into()))?;
        let id: ObjectId = stored
            .get_object_id("_id")
            .map_err(|e| PaperStoreError::Rejected(e.to_string()))?;
        let same_entry: bool = stored.get_decimal128("entrySolLamports")
            == Ok(&position.entry_sol_lamports)
            && stored.get_decimal128("tokensQty") == Ok(&position.tokens_qty)
            && stored.get_datetime("openedAt") == Ok(&position.opened_at);
        if !same_entry {
            return Err(PaperStoreError::EntryChanged(id));
        }
        Ok(StoredPosition {
            id,
            is_open: stored.get_str("status") == Ok("open"),
        })
    }

    async fn record_trade(&self, trade: &PaperTradeDoc) -> Result<(), PaperStoreError> {
        let mut on_insert: Document =
            bson::to_document(trade).map_err(|e| PaperStoreError::Rejected(e.to_string()))?;
        on_insert.remove("positionId");
        on_insert.remove("side");
        let written: mongodb::error::Result<UpdateResult> = self
            .trades
            .update_one(
                doc! { "positionId": trade.position_id, "side": trade.side.as_str() },
                doc! { "$setOnInsert": on_insert },
            )
            .upsert(true)
            .await;
        match written {
            Ok(_) => Ok(()),
            Err(e) if is_duplicate_key(&e) => Ok(()),
            Err(e) => Err(e.into()),
        }
    }
}

impl PaperStorage for MongoPaperStore {
    async fn open_signals(&self) -> Result<Vec<PaperSignal>, PaperStoreError> {
        let open: Vec<Document> = self
            .positions
            .find(doc! { "status": "open" })
            .await?
            .try_collect()
            .await?;
        Ok(open.into_iter().filter_map(signal_of).collect())
    }

    async fn points(
        &self,
        mint: &str,
        from: u64,
        to: u64,
    ) -> Result<Vec<CurvePoint>, PaperStoreError> {
        self.curves.points(mint, from, to).await
    }

    async fn save(
        &self,
        signal: &PaperSignal,
        outcome: &PaperOutcome,
    ) -> Result<SaveOutcome, PaperStoreError> {
        // The inherent method of the same name (inherent methods win over trait methods).
        MongoPaperStore::save(self, signal, outcome).await
    }
}

/// `None`, with an error line, for a document this worker cannot have written: one bad position must
/// not keep all the others from being resumed.
fn signal_of(document: Document) -> Option<PaperSignal> {
    let id: Option<ObjectId> = document.get_object_id("_id").ok();
    let position: PaperPositionDoc = bson::from_document(document)
        .inspect_err(|e| error!(error = %e, ?id, "unreadable open position: not resumed"))
        .ok()?;
    let Some(at) = secs_from_date(position.signal_at) else {
        error!(?id, "open position dated before 1970: not resumed");
        return None;
    };
    Some(PaperSignal {
        mint: position.mint,
        strategy: position.strategy,
        at,
        reasons: position.decision_reasons,
    })
}

struct StoredPosition {
    id: ObjectId,
    is_open: bool,
}

fn entry_of(outcome: &PaperOutcome) -> Option<&Fill> {
    match outcome {
        PaperOutcome::Pending => None,
        PaperOutcome::Open { entry, .. } | PaperOutcome::Closed { entry, .. } => Some(entry),
        PaperOutcome::Unevaluable { entry, .. } => entry.as_ref(),
    }
}

/// The fields that end a position; `None` while it is open. An unevaluable one gets no `closedAt`
/// and no amount: its sale never had a price.
fn final_fields(outcome: &PaperOutcome) -> Option<Document> {
    match outcome {
        PaperOutcome::Pending | PaperOutcome::Open { .. } => None,
        PaperOutcome::Closed { exit, reason, .. } => Some(doc! {
            "status": "closed",
            "closedAt": date_from_secs(exit.at),
            "exitSolLamports": u64_to_decimal128(exit.sol_lamports),
            "exitReason": exit_reason_name(*reason),
        }),
        PaperOutcome::Unevaluable { reason, .. } => Some(doc! {
            "status": "unevaluable",
            "exitReason": "unevaluable",
            "unevaluableReason": unevaluable_name(*reason),
        }),
    }
}
