//! The MongoDB implementation of [`TokenSink`].

use chrono::{DateTime, Utc};
use mongodb::bson::{self, doc};
use mongodb::error::{ErrorKind, RETRYABLE_WRITE_ERROR, WriteFailure};
use mongodb::{Collection, Database};

use super::indexes::TOKENS_COLLECTION;
use super::{RecordOutcome, SinkError, TokenSink};
use crate::integrations::pumpportal::NewTokenEvent;
use crate::models::TokenDoc;

/// MongoDB's "duplicate key" error code.
const DUPLICATE_KEY: i32 = 11_000;

/// Write-error codes that mean "this node cannot take the write right now" — a primary stepping
/// down (failover), a node shutting down or recovering, an operation cut by its time limit — not
/// "this document is wrong". The driver keeps these lists private (`RECOVERING_CODES`,
/// `NOTWRITABLEPRIMARY_CODES` in `mongodb::error`, SDAM spec), hence the copy; plus
/// `MaxTimeMSExpired` (50).
const NODE_UNAVAILABLE_CODES: [i32; 9] = [
    11_600, // InterruptedAtShutdown
    11_602, // InterruptedDueToReplStateChange
    13_436, // NotPrimaryOrSecondary
    189,    // PrimarySteppedDown
    91,     // ShutdownInProgress
    10_107, // NotWritablePrimary
    13_435, // NotPrimaryNoSecondaryOk
    10_058, // LegacyNotPrimary
    50,     // MaxTimeMSExpired
];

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
/// encode it: the same token would fail again, and the database is fine. A write error caused
/// by an unavailable node (labelled `RetryableWriteError`, or one of [`NODE_UNAVAILABLE_CODES`])
/// is not a refusal. The label branch has no unit test: the driver keeps `add_label` private, so a
/// test cannot build a labelled error. Anything else (network, server selection, pool, timeout…) is read as the database
/// failing.
fn is_rejection_of_this_document(error: &mongodb::error::Error) -> bool {
    match error.kind.as_ref() {
        ErrorKind::Write(WriteFailure::WriteError(write_error)) => {
            !error.contains_label(RETRYABLE_WRITE_ERROR)
                && !is_node_unavailable_code(write_error.code)
        }
        ErrorKind::InvalidArgument { .. } | ErrorKind::BsonSerialization(_) => true,
        _ => false,
    }
}

fn is_node_unavailable_code(code: i32) -> bool {
    NODE_UNAVAILABLE_CODES.contains(&code)
}

fn is_duplicate_key(error: &mongodb::error::Error) -> bool {
    matches!(
        error.kind.as_ref(),
        ErrorKind::Write(WriteFailure::WriteError(write_error)) if write_error.code == DUPLICATE_KEY
    )
}

#[cfg(test)]
mod tests {
    use mongodb::error::{Error, WriteError};

    use super::*;

    /// A write error as the server would send it (`WriteError` is `#[non_exhaustive]`: built by
    /// deserialisation, like the driver does).
    fn write_error(code: i32) -> Error {
        let write_error: WriteError =
            bson::from_document(doc! { "code": code, "errmsg": "test" }).unwrap();
        Error::from(ErrorKind::Write(WriteFailure::WriteError(write_error)))
    }

    #[test]
    fn a_node_unavailable_write_error_is_transient_not_a_refusal() {
        for code in [189, 10_107, 11_602, 91, 50] {
            assert!(
                !is_rejection_of_this_document(&write_error(code)),
                "code {code} means the node is unavailable: the token must be retried and count for the breaker"
            );
        }
    }

    #[test]
    fn a_document_error_is_a_refusal() {
        // 121 DocumentValidationFailure, 2 BadValue, 17_419 document too large.
        for code in [121, 2, 17_419] {
            assert!(
                is_rejection_of_this_document(&write_error(code)),
                "code {code}"
            );
        }
    }

    #[test]
    fn a_duplicate_key_is_recognised() {
        assert!(is_duplicate_key(&write_error(DUPLICATE_KEY)));
        assert!(!is_duplicate_key(&write_error(189)));
    }
}
