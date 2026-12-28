//! The webhooks of the Helius account: where Helius sends the transactions of the watched wallets.
//!
//! ```text
//!  GET  /v0/webhooks        every webhook of the account ──► Vec<Webhook>
//!  POST /v0/webhooks        create
//!  PUT  /v0/webhooks/<id>   change
//! ```
//!
//! 100 credits per call: <https://www.helius.dev/docs/webhooks>. The API key is in the address, the
//! secret of our route in the body: neither ever reaches an error or a log.

use std::collections::BTreeSet;
use std::future::Future;

use reqwest::{Client, Method, Response};
use serde::Deserialize;
use serde_json::{Value, json};
use thiserror::Error;

use super::http;
use crate::config::Secret;

pub const HELIUS_WEBHOOKS_URL: &str = "https://api-mainnet.helius-rpc.com/v0/webhooks";
/// Transactions read by Helius before they are sent; `raw` gives the bytes alone.
pub const ENHANCED: &str = "enhanced";
/// A webhook holds up to 100 000 addresses of 44 characters.
const MAX_LIST_BYTES: usize = 8 * 1024 * 1024;

/// What is read of a webhook.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Webhook {
    pub id: String,
    pub url: String,
    pub kind: String,
    pub addresses: BTreeSet<String>,
    /// It sends the secret our API expects. `false` too when Helius does not say (not documented).
    pub has_our_secret: bool,
}

/// A webhook as Helius describes it.
#[derive(Deserialize)]
struct WebhookBody {
    #[serde(rename = "webhookID")]
    id: String,
    #[serde(rename = "webhookURL")]
    url: String,
    #[serde(rename = "webhookType", default)]
    kind: String,
    #[serde(rename = "accountAddresses", default)]
    addresses: BTreeSet<String>,
    #[serde(rename = "authHeader")]
    auth_header: Option<Secret>,
}

/// Why Helius did not do what was asked.
#[derive(Debug, Error)]
pub enum WebhookFailure {
    #[error("no answer: {0}")]
    Http(#[from] reqwest::Error),
    #[error("HTTP status {0}")]
    Status(u16),
    #[error("unexpected answer")]
    Shape,
}

impl WebhookFailure {
    /// The same call would be refused again: a wrong key, a wrong address, an unknown answer.
    pub fn is_refusal(&self) -> bool {
        match self {
            Self::Http(_) => false,
            Self::Status(status) => (400..500).contains(status) && ![408, 429].contains(status),
            Self::Shape => true,
        }
    }
}

/// Manages the webhooks: Helius in production, a fake in tests.
pub trait Webhooks {
    fn all(&self) -> impl Future<Output = Result<Vec<Webhook>, WebhookFailure>> + Send;

    /// Sends the transactions of `addresses` to `url`.
    fn create(
        &self,
        url: &str,
        addresses: &BTreeSet<String>,
    ) -> impl Future<Output = Result<(), WebhookFailure>> + Send;

    /// Replaces the addresses of a webhook.
    fn update(
        &self,
        webhook: &Webhook,
        addresses: &BTreeSet<String>,
    ) -> impl Future<Output = Result<(), WebhookFailure>> + Send;
}

#[derive(Debug, Clone)]
pub struct HeliusWebhooks {
    http: Client,
    endpoint: String,
    api_key: Secret,
    /// What Helius sends back in the `Authorization` header: how our API recognises it.
    auth_secret: Secret,
}

impl HeliusWebhooks {
    pub fn new(
        endpoint: &str,
        api_key: Secret,
        auth_secret: Secret,
    ) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: http::client()?,
            endpoint: endpoint.to_owned(),
            api_key,
            auth_secret,
        })
    }

    async fn ask(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<Response, WebhookFailure> {
        let url = format!("{}{path}?api-key={}", self.endpoint, self.api_key.expose());
        let mut request = self.http.request(method, url);
        if let Some(body) = body {
            request = request.json(&body);
        }
        let answer: Response = request.send().await.map_err(reqwest::Error::without_url)?;
        if answer.status().is_success() {
            Ok(answer)
        } else {
            Err(WebhookFailure::Status(answer.status().as_u16()))
        }
    }

    fn read(&self, webhook: WebhookBody) -> Webhook {
        let secret: Option<&str> = webhook.auth_header.as_ref().map(Secret::expose);
        Webhook {
            has_our_secret: secret == Some(self.auth_secret.expose()),
            id: webhook.id,
            url: webhook.url,
            kind: webhook.kind,
            addresses: webhook.addresses,
        }
    }

    /// Complete every time: whether Helius keeps the fields left out of a change is not documented.
    fn definition(&self, url: &str, addresses: &BTreeSet<String>) -> Value {
        json!({
            "webhookURL": url,
            "webhookType": ENHANCED,
            "transactionTypes": ["ANY"],
            "accountAddresses": addresses,
            "authHeader": self.auth_secret.expose(),
        })
    }
}

impl Webhooks for HeliusWebhooks {
    async fn all(&self) -> Result<Vec<Webhook>, WebhookFailure> {
        let answer: Response = self.ask(Method::GET, "", None).await?;
        let body: Option<String> = http::read_body_up_to(answer, MAX_LIST_BYTES)
            .await
            .map_err(reqwest::Error::without_url)?;
        // serde's error is dropped: it can quote the body, and the secret with it
        let found: Vec<WebhookBody> = body
            .and_then(|body| serde_json::from_str(&body).ok())
            .ok_or(WebhookFailure::Shape)?;
        Ok(found
            .into_iter()
            .map(|webhook| self.read(webhook))
            .collect())
    }

    async fn create(&self, url: &str, addresses: &BTreeSet<String>) -> Result<(), WebhookFailure> {
        let definition: Value = self.definition(url, addresses);
        self.ask(Method::POST, "", Some(definition)).await.map(drop)
    }

    async fn update(
        &self,
        webhook: &Webhook,
        addresses: &BTreeSet<String>,
    ) -> Result<(), WebhookFailure> {
        let is_plain = webhook
            .id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b));
        if webhook.id.is_empty() || !is_plain {
            return Err(WebhookFailure::Shape); // it goes into the address
        }
        let definition: Value = self.definition(&webhook.url, addresses);
        let path = format!("/{}", webhook.id);
        self.ask(Method::PUT, &path, Some(definition))
            .await
            .map(drop)
    }
}
