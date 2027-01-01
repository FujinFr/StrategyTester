//! Mirror of `memecoin/api/src/modules/market/entities/return-report.entity.ts` (`returnreports`): what the price did
//! after each verdict, all tokens together.

use mongodb::bson;
use serde::{Deserialize, Serialize};

use super::token::TokenStatus;

/// `_id` of the only report.
pub const CURRENT_RETURNS: &str = "current";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnReportDoc {
    #[serde(rename = "_id")]
    pub id: String,
    pub computed_at: bson::DateTime,
    /// The verdicts counted are later than this.
    pub since: bson::DateTime,
    /// One per status and horizon reached by at least one token.
    pub rows: Vec<ReturnRowDoc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnRowDoc {
    pub status: TokenStatus,
    pub horizon_secs: i64,
    pub measured: i64,
    pub graduated: i64,
    pub missing: i64,
    /// Out of the measured ones, like the two below.
    pub rose: i64,
    pub doubled: i64,
    /// `None` when nothing was measured.
    pub median_return_bps: Option<i64>,
}
