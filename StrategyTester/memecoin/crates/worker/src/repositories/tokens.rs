//! The MongoDB implementation of [`TokenSink`].

use chrono::{DateTime, Utc};
use mongodb::bson::{self, doc};
use mongodb::{Collection, Database};

use super::indexes::TOKENS_COLLECTION;
use super::{RecordOutcome, SinkError, TokenSink};
use crate::integrations::pumpportal::NewTokenEvent;
use crate::models::{TokenDoc, TokenStatus};
use crate::utils::mongo::{is_duplicate_key, is_rejection_of_this_document};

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
        let mut fields = bson::to_document(&token_doc_from_event(event, received_at))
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

/// A freshly discovered token starts as `watched` (the entity's default).
/// `created_at` is the reception instant: PumpPortal gives no creation time. BSON dates are
/// milliseconds, so the conversion is explicit.
fn token_doc_from_event(event: &NewTokenEvent, received_at: DateTime<Utc>) -> TokenDoc {
    TokenDoc {
        mint: event.mint.clone(),
        name: event.name.clone(),
        symbol: event.symbol.clone(),
        creator: event.creator.clone(),
        created_at: bson::DateTime::from_millis(received_at.timestamp_millis()),
        status: TokenStatus::Watched,
        metadata_cid: event.metadata_cid.clone(),
        is_mayhem: event.is_mayhem,
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;

    use super::*;

    fn event() -> NewTokenEvent {
        NewTokenEvent {
            mint: "M".into(),
            name: "N".into(),
            symbol: "S".into(),
            creator: "C".into(),
            bonding_curve: Some("B".into()),
            metadata_cid: None,
            is_mayhem: None,
        }
    }

    #[test]
    fn the_document_has_the_entity_field_names_and_values() {
        let at = Utc.timestamp_opt(1_800_000_000, 0).unwrap();
        let doc = bson::to_document(&token_doc_from_event(&event(), at)).unwrap();
        let mut keys: Vec<&str> = doc.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(
            keys,
            [
                "createdAt",
                "creator",
                "isMayhem",
                "metadataCid",
                "mint",
                "name",
                "status",
                "symbol"
            ]
        );
        assert_eq!(doc.get_str("status").unwrap(), "watched");
    }

    #[test]
    fn dates_are_milliseconds_not_seconds() {
        let at = Utc.timestamp_opt(1_800_000_000, 0).unwrap();
        let doc = token_doc_from_event(&event(), at);
        assert_eq!(doc.created_at.timestamp_millis(), 1_800_000_000_000);
    }
}
