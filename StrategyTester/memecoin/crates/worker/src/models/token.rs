//! Mirror of `memecoin/api/src/modules/tokens/entities/token.entity.ts`.
//! A field change there means a change here (and the other way round).

use chrono::{DateTime, Utc};
use mongodb::bson;
use serde::{Deserialize, Serialize};

use crate::integrations::pumpportal::NewTokenEvent;

/// Mirror of `TOKEN_STATUSES` (`api/src/interfaces/memecoin.types.ts`): the same strings.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TokenStatus {
    Rejected,
    Quarantined,
    Watched,
    PaperEligible,
}

/// One document of the `tokens` collection. `_id` is not here: MongoDB generates the ObjectId.
///
/// Names are camelCase like the entity (ADR-016). There is no amount in a `Token`, so no
/// `Decimal128` yet: it comes with `curve_snapshots`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenDoc {
    pub mint: String,
    pub name: String,
    pub symbol: String,
    pub creator: String,
    /// A BSON date. ⚠️ Seconds vs milliseconds: BSON dates are **milliseconds** since the Unix
    /// epoch. The conversion is explicit in [`TokenDoc::from_event`], never a bare number.
    pub created_at: bson::DateTime,
    pub status: TokenStatus,
}

impl TokenDoc {
    /// A freshly discovered token starts as `watched` (the entity's default).
    /// `created_at` is the reception instant: PumpPortal gives no creation time.
    pub fn from_event(event: &NewTokenEvent, received_at: DateTime<Utc>) -> Self {
        Self {
            mint: event.mint.clone(),
            name: event.name.clone(),
            symbol: event.symbol.clone(),
            creator: event.creator.clone(),
            created_at: bson::DateTime::from_millis(received_at.timestamp_millis()),
            status: TokenStatus::Watched,
        }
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
        }
    }

    #[test]
    fn the_document_has_the_entity_field_names_and_values() {
        let at = Utc.timestamp_opt(1_800_000_000, 0).unwrap();
        let doc = bson::to_document(&TokenDoc::from_event(&event(), at)).unwrap();
        let mut keys: Vec<&str> = doc.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(
            keys,
            ["createdAt", "creator", "mint", "name", "status", "symbol"]
        );
        assert_eq!(doc.get_str("status").unwrap(), "watched");
    }

    #[test]
    fn dates_are_milliseconds_not_seconds() {
        let at = Utc.timestamp_opt(1_800_000_000, 0).unwrap();
        let doc = TokenDoc::from_event(&event(), at);
        assert_eq!(doc.created_at.timestamp_millis(), 1_800_000_000_000);
    }

    #[test]
    fn statuses_use_the_mongoose_enum_strings() {
        let names: Vec<String> = [
            TokenStatus::Rejected,
            TokenStatus::Quarantined,
            TokenStatus::Watched,
            TokenStatus::PaperEligible,
        ]
        .iter()
        .map(|s| serde_json::to_string(s).unwrap())
        .collect();
        assert_eq!(
            names,
            [
                r#""rejected""#,
                r#""quarantined""#,
                r#""watched""#,
                r#""paper_eligible""#
            ]
        );
    }
}
