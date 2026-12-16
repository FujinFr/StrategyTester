//! The MongoDB implementation of [`TokenSink`].

use chrono::{DateTime, Utc};
use mongodb::bson::{self, doc};
use mongodb::error::{ErrorKind, WriteFailure};
use mongodb::{Collection, Database};

use super::indexes::TOKENS_COLLECTION;
use super::token::TokenDoc;
use crate::ingest::{NewTokenEvent, RecordOutcome, SinkError, TokenSink};

/// MongoDB's "duplicate key" error code.
const DUPLICATE_KEY: i32 = 11_000;

/// Writes tokens into the `tokens` collection.
#[derive(Debug, Clone)]
pub struct MongoTokenSink {
    tokens: Collection<TokenDoc>,
}

impl MongoTokenSink {
    pub fn new(database: &Database) -> Self {
        Self {
            tokens: database.collection(TOKENS_COLLECTION),
        }
    }
}

impl TokenSink for MongoTokenSink {
    /// Idempotent by `mint` (spec § 5.2): `$setOnInsert` writes the fields only when the
    /// upsert creates the document, so a second event for the same mint changes nothing.
    ///
    /// The filter `{ mint }` already puts `mint` into a created document, hence it is left out of
    /// the `$setOnInsert` body. The API's unique index on `mint` is the safety net: if two
    /// upserts ever race, the loser gets a duplicate-key error, handled as "already known".
    async fn record(
        &self,
        event: &NewTokenEvent,
        received_at: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        let mut fields = bson::to_document(&TokenDoc::from_event(event, received_at))
            .map_err(|e| SinkError::rejected(e.to_string()))?;
        fields.remove("mint");

        let result = self
            .tokens
            .update_one(
                doc! { "mint": &event.mint },
                doc! { "$setOnInsert": fields },
            )
            .upsert(true)
            .await;
        match result {
            Ok(done) if done.upserted_id.is_some() => Ok(RecordOutcome::Inserted),
            Ok(_) => Ok(RecordOutcome::AlreadyKnown),
            Err(e) if is_duplicate_key(&e) => Ok(RecordOutcome::AlreadyKnown),
            Err(e) if is_rejection_of_this_document(&e) => Err(SinkError::rejected(e.to_string())),
            Err(e) => Err(SinkError::transient(e.to_string())),
        }
    }
}

/// The server refused this document (validator, too large, bad field) or the driver could not
/// encode it: the same token would fail again, and the database is fine. Anything else
/// (network, server selection, pool, timeout…) is read as the database failing.
fn is_rejection_of_this_document(error: &mongodb::error::Error) -> bool {
    matches!(
        error.kind.as_ref(),
        ErrorKind::Write(WriteFailure::WriteError(_))
            | ErrorKind::InvalidArgument { .. }
            | ErrorKind::BsonSerialization(_)
    )
}

fn is_duplicate_key(error: &mongodb::error::Error) -> bool {
    matches!(
        error.kind.as_ref(),
        ErrorKind::Write(WriteFailure::WriteError(write_error)) if write_error.code == DUPLICATE_KEY
    )
}
