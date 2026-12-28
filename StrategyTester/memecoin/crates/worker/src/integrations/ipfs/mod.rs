//! The metadata JSON of a token, on IPFS: which X account does the token announce? (spec § 10.3)
//!
//! ```text
//!  uri of the creation event ── ipfs_cid ──► CID ──► <our gateway>/<CID> ──► {"twitter": …}
//!  (any address, a stranger's)               (stored)                         │ a profile link only
//!                                                                             ▼
//!                                                                   Announced::Account
//! ```
//!
//! The creator writes the JSON: naming an account proves nothing until that account names the token.

mod metadata;

use std::future::Future;

use memecoin_core::Announced;
use reqwest::{Client, Response, StatusCode};
use tracing::warn;

pub use metadata::{ipfs_cid, parse_metadata};

use super::http;

/// Asks a gateway for the X account of a token. Never fails: no answer is an answer.
pub trait AnnouncedAccounts {
    fn announced(&self, metadata_cid: &str) -> impl Future<Output = Announced> + Send;
}

#[derive(Debug, Clone)]
pub struct IpfsClient {
    http: Client,
    gateway: String,
}

impl IpfsClient {
    /// `gateway`: the address a CID is added to, `https://host/ipfs`.
    pub fn new(gateway: &str) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: http::client()?,
            gateway: gateway.trim_end_matches('/').to_owned(),
        })
    }

    async fn metadata(&self, cid: &str) -> Result<Option<String>, reqwest::Error> {
        let url = format!("{}/{cid}", self.gateway);
        let response: Response = self.http.get(url).send().await?;
        if response.status() != StatusCode::OK {
            warn!(status = %response.status(), "the IPFS gateway refused to answer");
            return Ok(None);
        }
        http::read_body(response).await
    }
}

impl AnnouncedAccounts for IpfsClient {
    async fn announced(&self, metadata_cid: &str) -> Announced {
        match self.metadata(metadata_cid).await {
            Ok(body) => body
                .and_then(|body| parse_metadata(&body))
                .unwrap_or(Announced::Unavailable),
            Err(e) => {
                warn!(error = %e, "the IPFS gateway did not answer");
                Announced::Unavailable
            }
        }
    }
}
