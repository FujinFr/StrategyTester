//! Writes one curve snapshot into `curvesnapshots`, idempotently.
//!
//! ```text
//!  write(mint, captured_at, state)
//!    ├─ mint ──► token _id   (cache, else `find_one` on `tokens`)   absent ─► UnknownToken
//!    └─ insert_one(CurveSnapshotDoc)                                dup key ─► Duplicate
//! ```
//!
//! The unique index `{ token, capturedAt }` (owned by the API) is what turns a replayed write into
//! a duplicate-key error. Without it `insert_one` would store duplicates silently, so the
//! start-up wiring MUST refuse to run when `unique_snapshot_index_exists` is `false` (wave W7).

use std::collections::HashMap;
use std::sync::Mutex;

use chrono::{DateTime, Utc};
use memecoin_core::CurveState;
use mongodb::bson::{Document, doc, oid::ObjectId};
use mongodb::{Collection, Database};

use super::{SNAPSHOTS_COLLECTION, SnapshotSink, TOKENS_COLLECTION};
use crate::models::CurveSnapshotDoc;
use crate::utils::mongo::{is_duplicate_key, is_rejection_of_this_document};

/// Mints kept in the `mint → _id` cache (a few dozen tokens are watched at once).
const CACHE_CAPACITY: usize = 2_048;

/// What happened to one snapshot.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WriteOutcome {
    Inserted,
    /// Same `{ token, capturedAt }` (millisecond resolution) already stored: nothing changed.
    /// The state is not compared, so two different states in the same millisecond keep the first.
    Duplicate,
    /// No `tokens` document for this mint (the ingestion may have lost the event).
    UnknownToken,
}

/// A failed write. The text comes from the driver, which never prints the connection string.
#[derive(Debug, thiserror::Error)]
#[error("curve snapshot write failed: {message}")]
pub struct WriteError {
    pub message: String,
    /// `true` when the database itself is failing: worth a retry. `false` when THIS snapshot was
    /// refused (bad document, validator): the same write would be refused again.
    pub transient: bool,
}

impl WriteError {
    /// The database is failing.
    pub fn transient(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            transient: true,
        }
    }

    /// This snapshot was refused.
    pub fn rejected(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            transient: false,
        }
    }
}

/// Writes snapshots into `curvesnapshots`.
#[derive(Debug)]
pub struct MongoSnapshotWriter {
    snapshots: Collection<CurveSnapshotDoc>,
    tokens: Collection<Document>,
    token_ids: Mutex<TokenIdCache>,
}

impl MongoSnapshotWriter {
    pub fn new(database: &Database) -> Self {
        Self {
            snapshots: database.collection(SNAPSHOTS_COLLECTION),
            tokens: database.collection(TOKENS_COLLECTION),
            token_ids: Mutex::new(TokenIdCache::new(CACHE_CAPACITY)),
        }
    }

    /// Stores the state read at `captured_at` for `mint`. Idempotent: the same instant twice is
    /// `Duplicate`, not an error.
    pub async fn write(
        &self,
        mint: &str,
        captured_at: DateTime<Utc>,
        state: &CurveState,
    ) -> Result<WriteOutcome, WriteError> {
        let Some(token_id) = self.token_id(mint).await? else {
            return Ok(WriteOutcome::UnknownToken);
        };
        let snapshot: CurveSnapshotDoc = CurveSnapshotDoc::new(token_id, captured_at, state);
        match self.snapshots.insert_one(&snapshot).await {
            Ok(_) => Ok(WriteOutcome::Inserted),
            Err(e) if is_duplicate_key(&e) => Ok(WriteOutcome::Duplicate),
            Err(e) => Err(write_error(&e)),
        }
    }

    /// The `_id` of the token, from the cache or else from `tokens`. An unknown mint is not
    /// cached: the token may be recorded a moment later. A hit is never re-checked: the cache
    /// assumes `tokens` documents are not deleted and re-created (no job does it today; a
    /// retention job would have to restart or bypass the writer).
    async fn token_id(&self, mint: &str) -> Result<Option<ObjectId>, WriteError> {
        if let Some(id) = self.cached_id(mint) {
            return Ok(Some(id));
        }
        let found: Option<Document> = self
            .tokens
            .find_one(doc! { "mint": mint })
            .projection(doc! { "_id": 1 })
            .await
            .map_err(|e| write_error(&e))?;
        let Some(id) = found.and_then(|document| document.get_object_id("_id").ok()) else {
            return Ok(None);
        };
        self.remember_id(mint, id);
        Ok(Some(id))
    }

    // The lock is never held across an `.await`; a poisoned lock only means another thread
    // panicked mid-update of a plain map, which stays usable.
    fn cached_id(&self, mint: &str) -> Option<ObjectId> {
        let cache = self.token_ids.lock().unwrap_or_else(|p| p.into_inner());
        cache.get(mint)
    }

    fn remember_id(&self, mint: &str, id: ObjectId) {
        let mut cache = self.token_ids.lock().unwrap_or_else(|p| p.into_inner());
        cache.insert(mint, id);
    }
}

impl SnapshotSink for MongoSnapshotWriter {
    async fn write(
        &self,
        mint: &str,
        captured_at: DateTime<Utc>,
        state: &CurveState,
    ) -> Result<WriteOutcome, WriteError> {
        // The inherent method of the same name (inherent methods win over trait methods).
        MongoSnapshotWriter::write(self, mint, captured_at, state).await
    }
}

/// Bounded `mint → _id` map: emptied when full (a refill costs one `find_one` per live token).
#[derive(Debug)]
struct TokenIdCache {
    capacity: usize,
    ids: HashMap<String, ObjectId>,
}

impl TokenIdCache {
    fn new(capacity: usize) -> Self {
        Self {
            capacity,
            ids: HashMap::new(),
        }
    }

    fn get(&self, mint: &str) -> Option<ObjectId> {
        self.ids.get(mint).copied()
    }

    fn insert(&mut self, mint: &str, id: ObjectId) {
        if self.ids.len() >= self.capacity && !self.ids.contains_key(mint) {
            self.ids.clear();
        }
        self.ids.insert(mint.to_owned(), id);
    }
}

fn write_error(error: &mongodb::error::Error) -> WriteError {
    if is_rejection_of_this_document(error) {
        WriteError::rejected(error.to_string())
    } else {
        WriteError::transient(error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn id(n: u8) -> ObjectId {
        ObjectId::from_bytes([n; 12])
    }

    #[test]
    fn the_cache_returns_what_was_inserted() {
        let mut cache = TokenIdCache::new(2);
        assert_eq!(cache.get("a"), None);
        cache.insert("a", id(1));
        assert_eq!(cache.get("a"), Some(id(1)));
    }

    #[test]
    fn a_full_cache_is_emptied_before_a_new_mint_is_added() {
        let mut cache = TokenIdCache::new(2);
        cache.insert("a", id(1));
        cache.insert("b", id(2));
        cache.insert("c", id(3));
        assert_eq!(cache.get("a"), None);
        assert_eq!(cache.get("b"), None);
        assert_eq!(cache.get("c"), Some(id(3)));
        assert_eq!(cache.ids.len(), 1);
    }

    #[test]
    fn re_inserting_a_known_mint_never_empties_a_full_cache() {
        let mut cache = TokenIdCache::new(2);
        cache.insert("a", id(1));
        cache.insert("b", id(2));
        cache.insert("a", id(9));
        assert_eq!(cache.get("a"), Some(id(9)));
        assert_eq!(cache.get("b"), Some(id(2)));
    }
}
