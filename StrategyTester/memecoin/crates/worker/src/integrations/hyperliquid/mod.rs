//! Hyperliquid's public market data: the daily price of SOL. No key, no account.
//!
//! ```text
//!  POST /info {"type": "candleSnapshot", …} ──► candles ──► DailyPrices {today, past days}
//! ```
//!
//! Doc: <https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint>

mod candles;

use std::future::Future;

use chrono::{DateTime, TimeDelta, Utc};
use reqwest::{Client, RequestBuilder, Response, StatusCode};
use serde_json::{Value, json};
use thiserror::Error;

pub use candles::{DailyPrices, parse_candles};

use super::http;

pub const HYPERLIQUID_INFO_URL: &str = "https://api.hyperliquid.xyz/info";

/// Past days asked for, besides today.
pub const PRICE_HISTORY_DAYS: i64 = 30;

/// Why there is no price.
#[derive(Debug, Error)]
pub enum PriceFailure {
    #[error("no answer: {0}")]
    Http(#[from] reqwest::Error),
    #[error("HTTP status {0}")]
    Status(u16),
    #[error("unexpected answer")]
    Shape,
}

/// Gives the price of SOL: Hyperliquid in production, a fake in tests.
pub trait SolPrices {
    fn daily(
        &self,
        now: DateTime<Utc>,
    ) -> impl Future<Output = Result<DailyPrices, PriceFailure>> + Send;
}

#[derive(Debug, Clone)]
pub struct HyperliquidClient {
    http: Client,
    url: String,
}

impl HyperliquidClient {
    /// `url` is [`HYPERLIQUID_INFO_URL`], or a local server in the tests.
    pub fn new(url: impl Into<String>) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: http::client()?,
            url: url.into(),
        })
    }
}

impl SolPrices for HyperliquidClient {
    async fn daily(&self, now: DateTime<Utc>) -> Result<DailyPrices, PriceFailure> {
        let request: RequestBuilder = self.http.post(&self.url).json(&daily_candles(now));
        let response: Response = request.send().await?;
        if response.status() != StatusCode::OK {
            return Err(PriceFailure::Status(response.status().as_u16()));
        }
        http::read_body(response)
            .await?
            .and_then(|body| parse_candles(&body, now))
            .ok_or(PriceFailure::Shape)
    }
}

/// The candle of today and those of the [`PRICE_HISTORY_DAYS`] days before (UTC days).
fn daily_candles(now: DateTime<Utc>) -> Value {
    let since: DateTime<Utc> = now - TimeDelta::days(PRICE_HISTORY_DAYS);
    json!({
        "type": "candleSnapshot",
        "req": {
            "coin": "SOL",
            "interval": "1d",
            "startTime": since.timestamp_millis(),
            "endTime": now.timestamp_millis(),
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_for_thirty_days_of_sol() {
        let now = DateTime::from_timestamp_millis(1_798_468_620_123).unwrap();
        let expected = json!({
            "type": "candleSnapshot",
            "req": {
                "coin": "SOL", "interval": "1d",
                "startTime": 1_795_876_620_123_i64, "endTime": 1_798_468_620_123_i64,
            },
        });
        assert_eq!(daily_candles(now), expected);
    }
}
