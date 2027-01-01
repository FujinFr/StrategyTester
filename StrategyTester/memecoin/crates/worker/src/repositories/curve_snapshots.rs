//! Writes one curve snapshot into `curvesnapshots`, idempotently.
//!
//! ```text
//!  write(mint, captured_at, state, is_repeat)
//!    ├─ mint ──► token _id   (cache, else `find_one` on `tokens`)   absent ─► UnknownToken
//!    └─ insert_one(CurveSnapshotDoc)                                dup key ─► Duplicate
//! ```
//!
//! Retention (spec § 13): the first change of each minute of a token and the end of its curve are kept
//! for good; the others carry `expiresAt`, and a TTL index of the API erases them. No job to run.
//!
//! The unique index `{ token, capturedAt }` (owned by the API) is what turns a replayed write into
//! a duplicate-key error. Without it `insert_one` would store duplicates silently, so the
//! start-up wiring (`main.rs`) refuses to run while `unique_snapshot_index_exists` is `false`.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use chrono::{DateTime, Utc};
use memecoin_core::CurveState;
use mongodb::bson::{Document, doc, oid::ObjectId};
use mongodb::{Collection, Database};

use super::{SNAPSHOTS_COLLECTION, SnapshotSink, TOKENS_COLLECTION};
use crate::models::CurveSnapshotDoc;
use crate::utils::mongo::{is_duplicate_key, is_rejection_of_this_document};

/// Mints kept in the cache (a few dozen tokens are watched at once).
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
    known: Mutex<TokenCache>,
    /// Life of a snapshot that is not kept for good.
    raw_life: Duration,
}

impl MongoSnapshotWriter {
    pub fn new(database: &Database, raw_life: Duration) -> Self {
        Self {
            snapshots: database.collection(SNAPSHOTS_COLLECTION),
            tokens: database.collection(TOKENS_COLLECTION),
            known: Mutex::new(TokenCache::new(CACHE_CAPACITY)),
            raw_life,
        }
    }

    /// Stores the state read at `captured_at` for `mint`. Idempotent: the same instant twice is
    /// `Duplicate`, not an error. Kept for good: the first change of each minute and the end of the
    /// curve; the rest expires after `raw_life`.
    pub async fn write(
        &self,
        mint: &str,
        captured_at: DateTime<Utc>,
        state: &CurveState,
        is_repeat: bool,
    ) -> Result<WriteOutcome, WriteError> {
        let Some(token) = self.token(mint).await? else {
            return Ok(WriteOutcome::UnknownToken);
        };
        let mut snapshot = CurveSnapshotDoc::new(token.id, captured_at, state, is_repeat);
        let minute: i64 = captured_at.timestamp().div_euclid(60);
        // A repeat says nothing the state before it does not: it never takes the place of its minute.
        let kept_minute: Option<i64> = if is_repeat {
            token.kept_minute
        } else {
            Some(minute)
        };
        if is_repeat || (token.kept_minute == Some(minute) && !state.complete) {
            snapshot = snapshot.expiring_at(captured_at + self.raw_life);
        }
        match self.snapshots.insert_one(&snapshot).await {
            Ok(_) => {
                self.remember(mint, token.id, kept_minute); // once stored: a failed write is tried again as it was
                Ok(WriteOutcome::Inserted)
            }
            Err(e) if is_duplicate_key(&e) => {
                // stored by an earlier try whose answer was lost: its minute is covered too
                self.remember(mint, token.id, kept_minute);
                Ok(WriteOutcome::Duplicate)
            }
            Err(e) => Err(write_error(&e)),
        }
    }

    /// The token, from the cache or else from `tokens`. An unknown mint is not
    /// cached: the token may be recorded a moment later. A hit is never re-checked: the cache
    /// assumes `tokens` documents are not deleted and re-created (no job does it today; a
    /// retention job would have to restart or bypass the writer).
    async fn token(&self, mint: &str) -> Result<Option<KnownToken>, WriteError> {
        if let Some(token) = self.cached(mint) {
            return Ok(Some(token));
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
        Ok(Some(self.remember(mint, id, None)))
    }

    // The lock is never held across an `.await`; a poisoned lock only means another thread
    // panicked mid-update of a plain map, which stays usable.
    fn cached(&self, mint: &str) -> Option<KnownToken> {
        let cache = self.known.lock().unwrap_or_else(|p| p.into_inner());
        cache.get(mint)
    }

    fn remember(&self, mint: &str, id: ObjectId, kept_minute: Option<i64>) -> KnownToken {
        let token = KnownToken { id, kept_minute };
        let mut cache = self.known.lock().unwrap_or_else(|p| p.into_inner());
        cache.insert(mint, token);
        token
    }
}

impl SnapshotSink for MongoSnapshotWriter {
    async fn write(
        &self,
        mint: &str,
        captured_at: DateTime<Utc>,
        state: &CurveState,
        is_repeat: bool,
    ) -> Result<WriteOutcome, WriteError> {
        // The inherent method of the same name (inherent methods win over trait methods).
        MongoSnapshotWriter::write(self, mint, captured_at, state, is_repeat).await
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct KnownToken {
    id: ObjectId,
    /// Last minute (since the Unix epoch) with a snapshot kept for good. Lost at a restart: one more is kept.
    kept_minute: Option<i64>,
}

/// Bounded map by mint: emptied when full (a refill costs one `find_one` per live token).
#[derive(Debug)]
struct TokenCache {
    capacity: usize,
    tokens: HashMap<String, KnownToken>,
}

impl TokenCache {
    fn new(capacity: usize) -> Self {
        Self {
            capacity,
            tokens: HashMap::new(),
        }
    }

    fn get(&self, mint: &str) -> Option<KnownToken> {
        self.tokens.get(mint).copied()
    }

    fn insert(&mut self, mint: &str, token: KnownToken) {
        if self.tokens.len() >= self.capacity && !self.tokens.contains_key(mint) {
            self.tokens.clear();
        }
        self.tokens.insert(mint.to_owned(), token);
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

    fn id(n: u8) -> KnownToken {
        KnownToken {
            id: ObjectId::from_bytes([n; 12]),
            kept_minute: None,
        }
    }

    #[test]
    fn the_cache_returns_what_was_inserted() {
        let mut cache = TokenCache::new(2);
        assert_eq!(cache.get("a"), None);
        cache.insert("a", id(1));
        assert_eq!(cache.get("a"), Some(id(1)));
    }

    #[test]
    fn a_full_cache_is_emptied_before_a_new_mint_is_added() {
        let mut cache = TokenCache::new(2);
        cache.insert("a", id(1));
        cache.insert("b", id(2));
        cache.insert("c", id(3));
        assert_eq!(cache.get("a"), None);
        assert_eq!(cache.get("b"), None);
        assert_eq!(cache.get("c"), Some(id(3)));
        assert_eq!(cache.tokens.len(), 1);
    }

    #[test]
    fn re_inserting_a_known_mint_never_empties_a_full_cache() {
        let mut cache = TokenCache::new(2);
        cache.insert("a", id(1));
        cache.insert("b", id(2));
        cache.insert("a", id(9));
        assert_eq!(cache.get("a"), Some(id(9)));
        assert_eq!(cache.get("b"), Some(id(2)));
    }
}
