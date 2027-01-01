//! Questions asked to a Solana node over HTTP (Helius): the trades of a curve, and the mint of a token.
//! Read-only calls; nothing here signs or sends a transaction.
//!
//! ```text
//!  getTransactionsForAddress(curve) ──► Page { trades, last position, next page }     10 credits
//!  getAccountInfo(mint) ──────────────► MintAccount { supply, authorities }            1 credit
//!  getMultipleAccounts(curves) ───────► one CurveState or None per curve, 100 at most  1 credit
//! ```
//!
//! `getTransactionsForAddress` exists at Helius only:
//! <https://www.helius.dev/docs/rpc/gettransactionsforaddress>. Prices:
//! <https://www.helius.dev/docs/billing/credits>.

mod answers;

use std::future::Future;

use memecoin_core::CurveState;
use reqwest::{Client, Response};
use serde_json::{Value, json};
use thiserror::Error;

pub use answers::{MintAccount, Page, Position, parse_curves, parse_mint, parse_page};

use super::http;
use crate::config::Secret;

/// Transactions in one page. Helius bills 10 credits per 100 full transactions, rounded up.
const PAGE_SIZE: u32 = 100;
pub const PAGE_CREDITS: u64 = 10;
pub const MINT_CREDITS: u64 = 1;
/// A transaction weighs about 10 kB, 100 of them about 1 MB.
const MAX_PAGE_BYTES: usize = 16 * 1024 * 1024;
const MAX_MINT_BYTES: usize = 64 * 1024;
/// Accounts in one `getMultipleAccounts`: the limit of the method. The call has one price, whatever their number.
pub const MAX_CURVES: usize = 100;
pub const CURVES_CREDITS: u64 = 1;
/// A curve account is a few hundred bytes.
const MAX_CURVES_BYTES: usize = 1024 * 1024;

/// Why a question got no usable answer. No text here ever holds the URL: it carries the API key.
#[derive(Debug, Error)]
pub enum RpcFailure {
    #[error("no answer: {0}")]
    Http(#[from] reqwest::Error),
    #[error("HTTP status {0}")]
    Status(u16),
    #[error("the body is too long or not UTF-8")]
    Body,
    #[error("refused by the node: {code} {message}")]
    Refused { code: i64, message: String },
    #[error("unexpected answer: {0}")]
    Shape(&'static str),
}

impl RpcFailure {
    /// Helius bills the answers it gave, even those that cannot be read here. Its errors are free.
    pub fn is_billed(&self) -> bool {
        matches!(self, Self::Body | Self::Shape(_))
    }
}

/// Whether the call that gave `answer` was billed, readable or not.
pub fn is_billed<T>(answer: &Result<T, RpcFailure>) -> bool {
    answer.as_ref().err().is_none_or(RpcFailure::is_billed)
}

/// Reads the chain: Helius in production, a fake in tests.
pub trait ChainReader {
    /// The successful transactions of `curve` from `from_slot` on, oldest first. `next` is the
    /// [`Page::next`] of the page before.
    fn page(
        &self,
        curve: &str,
        from_slot: Option<u64>,
        next: Option<&str>,
    ) -> impl Future<Output = Result<Page, RpcFailure>> + Send;

    fn mint(&self, mint: &str) -> impl Future<Output = Result<MintAccount, RpcFailure>> + Send;
}

/// Reads many curves at once: Helius in production, a fake in tests.
pub trait CurveReader {
    /// The state of each curve now, in the order asked, [`MAX_CURVES`] at most. `None`: no such account, or
    /// not a curve priced in SOL.
    fn curves(
        &self,
        addresses: &[&str],
    ) -> impl Future<Output = Result<Vec<Option<CurveState>>, RpcFailure>> + Send;
}

#[derive(Debug, Clone)]
pub struct RpcClient {
    http: Client,
    url: Secret,
}

impl RpcClient {
    pub fn new(url: Secret) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: http::client()?,
            url,
        })
    }

    async fn ask(
        &self,
        method: &str,
        params: Value,
        max_bytes: usize,
    ) -> Result<String, RpcFailure> {
        let question = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
        let answer: Response = self
            .http
            .post(self.url.expose())
            .json(&question)
            .send()
            .await
            .map_err(reqwest::Error::without_url)?;
        if !answer.status().is_success() {
            return Err(RpcFailure::Status(answer.status().as_u16()));
        }
        http::read_body_up_to(answer, max_bytes)
            .await
            .map_err(reqwest::Error::without_url)?
            .ok_or(RpcFailure::Body)
    }
}

impl ChainReader for RpcClient {
    async fn page(
        &self,
        curve: &str,
        from_slot: Option<u64>,
        next: Option<&str>,
    ) -> Result<Page, RpcFailure> {
        let params: Value = page_params(curve, from_slot, next);
        let body = self.ask("getTransactionsForAddress", params, MAX_PAGE_BYTES);
        parse_page(&body.await?)
    }

    async fn mint(&self, mint: &str) -> Result<MintAccount, RpcFailure> {
        let params = json!([mint, { "encoding": "base64", "commitment": "confirmed" }]);
        let body = self.ask("getAccountInfo", params, MAX_MINT_BYTES);
        parse_mint(&body.await?)
    }
}

impl CurveReader for RpcClient {
    async fn curves(&self, addresses: &[&str]) -> Result<Vec<Option<CurveState>>, RpcFailure> {
        let params = json!([addresses, { "encoding": "base64", "commitment": "confirmed" }]);
        let body = self.ask("getMultipleAccounts", params, MAX_CURVES_BYTES);
        parse_curves(&body.await?, addresses.len())
    }
}

/// `base64`: the shortest encoding of the transaction itself, of which only the logs are read.
fn page_params(curve: &str, from_slot: Option<u64>, next: Option<&str>) -> Value {
    let mut filters = json!({ "status": "succeeded" });
    if let Some(slot) = from_slot {
        filters["slot"] = json!({ "gte": slot });
    }
    let mut options = json!({
        "transactionDetails": "full",
        "sortOrder": "asc",
        "limit": PAGE_SIZE,
        "commitment": "confirmed",
        "encoding": "base64",
        "maxSupportedTransactionVersion": 0,
        "filters": filters,
    });
    if let Some(next) = next {
        options["paginationToken"] = json!(next);
    }
    json!([curve, options])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_is_asked_oldest_first_from_a_slot() {
        let first = page_params("CURVE", None, None);
        assert_eq!(first[0], "CURVE");
        assert_eq!(first[1]["sortOrder"], "asc");
        assert_eq!(first[1]["filters"], json!({ "status": "succeeded" }));
        assert!(first[1].get("paginationToken").is_none());
        let next = page_params("CURVE", Some(7), Some("7:3"));
        assert_eq!(next[1]["filters"]["slot"], json!({ "gte": 7 }));
        assert_eq!(next[1]["paginationToken"], "7:3");
    }
}
