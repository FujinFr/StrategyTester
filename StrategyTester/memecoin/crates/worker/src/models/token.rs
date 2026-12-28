//! Mirror of `memecoin/api/src/modules/tokens/entities/token.entity.ts`.
//! A field change there means a change here (and the other way round).

use memecoin_core::Status;
use mongodb::bson;
use serde::{Deserialize, Serialize};

/// Mirror of `TOKEN_STATUSES` (`api/src/interfaces/memecoin.types.ts`): the same strings.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TokenStatus {
    Rejected,
    Quarantined,
    Watched,
    PaperEligible,
}

impl From<Status> for TokenStatus {
    fn from(status: Status) -> Self {
        match status {
            Status::EligiblePaper => TokenStatus::PaperEligible,
            Status::Watched => TokenStatus::Watched,
            Status::Quarantine => TokenStatus::Quarantined,
            Status::Rejected => TokenStatus::Rejected,
        }
    }
}

impl From<TokenStatus> for Status {
    fn from(status: TokenStatus) -> Self {
        match status {
            TokenStatus::PaperEligible => Status::EligiblePaper,
            TokenStatus::Watched => Status::Watched,
            TokenStatus::Quarantined => Status::Quarantine,
            TokenStatus::Rejected => Status::Rejected,
        }
    }
}

/// One document of the `tokens` collection. `_id` is not here: MongoDB generates the ObjectId.
///
/// Names are camelCase like the entity (ADR-016). There is no amount in a `Token`, so no
/// `Decimal128` yet: it comes with `curve_snapshots`. `xAccount` is not here either: absent means "not
/// read yet", and `MongoXAccountStore` writes it later.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenDoc {
    pub mint: String,
    pub name: String,
    pub symbol: String,
    pub creator: String,
    /// A BSON date. ⚠️ Seconds vs milliseconds: BSON dates are **milliseconds** since the Unix
    /// epoch. The conversion is explicit in `repositories::tokens::token_doc_from_event`, never a bare number.
    pub created_at: bson::DateTime,
    pub status: TokenStatus,
    /// IPFS identifier of the metadata JSON written by the creator.
    pub metadata_cid: Option<String>,
    /// Pump.fun's "mayhem" mode; `None` when the event does not say.
    pub is_mayhem: Option<bool>,
}

#[cfg(test)]
mod tests {
    use super::*;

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
