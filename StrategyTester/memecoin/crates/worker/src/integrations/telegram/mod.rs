//! Messages to the operator through a Telegram bot.
//!
//! ```text
//!  POST /bot<token>/sendMessage {chat_id, text} ──► {ok: true}
//!                                               └─► {ok: false, description, parameters: {retry_after}}
//! ```
//!
//! Doc: <https://core.telegram.org/bots/api#sendmessage>. The token is in the address: it never reaches an error or
//! a log. The operator must have written to the bot first: a bot cannot open a conversation.

use std::future::Future;
use std::time::Duration;

use reqwest::{Client, Response};
use serde::Deserialize;
use serde_json::{Value, json};
use thiserror::Error;

use super::http;
use crate::config::Secret;
use crate::utils::text::snippet;

pub const TELEGRAM_URL: &str = "https://api.telegram.org";
const TOO_MANY_REQUESTS: u16 = 429;
/// When Telegram says to wait without saying how long.
const DEFAULT_WAIT: Duration = Duration::from_secs(30);

/// Why a message was not sent, or maybe not.
#[derive(Debug, Error)]
pub enum MessageFailure {
    #[error("no answer: {0}")]
    Http(#[from] reqwest::Error),
    #[error("too many messages: wait {} s", .0.as_secs())]
    TooMany(Duration),
    #[error("HTTP status {status}: {why}")]
    Status { status: u16, why: String },
}

impl MessageFailure {
    /// The same message would be refused again: a wrong token, an unknown conversation.
    pub fn is_refusal(&self) -> bool {
        matches!(self, Self::Status { status, .. } if (400..500).contains(status) && *status != 408)
    }
}

/// Sends a text to the operator: Telegram in production, a fake in tests.
pub trait Messenger {
    fn send(&self, text: &str) -> impl Future<Output = Result<(), MessageFailure>> + Send;
}

#[derive(Debug, Clone)]
pub struct Telegram {
    http: Client,
    endpoint: String,
    bot_token: Secret,
    /// A number, or the `@name` of a channel.
    chat_id: Value,
}

#[derive(Deserialize, Default)]
struct Refusal {
    #[serde(default)]
    description: String,
    #[serde(default)]
    parameters: Parameters,
}

#[derive(Deserialize, Default)]
struct Parameters {
    retry_after: Option<u64>,
}

impl Telegram {
    /// `endpoint` is [`TELEGRAM_URL`], or a local server in the tests.
    pub fn new(endpoint: &str, bot_token: Secret, chat_id: &str) -> Result<Self, reqwest::Error> {
        Ok(Self {
            http: http::client()?,
            endpoint: endpoint.to_owned(),
            bot_token,
            chat_id: chat_id
                .parse::<i64>()
                .map_or_else(|_| Value::from(chat_id), Value::from),
        })
    }

    /// No `parse_mode`: the text is shown as it is.
    fn message(&self, text: &str) -> Value {
        json!({
            "chat_id": self.chat_id,
            "text": text,
            "link_preview_options": { "is_disabled": true },
        })
    }
}

impl Messenger for Telegram {
    async fn send(&self, text: &str) -> Result<(), MessageFailure> {
        let token: &str = self.bot_token.expose();
        let url = format!("{}/bot{token}/sendMessage", self.endpoint);
        let answer: Response = self
            .http
            .post(url)
            .json(&self.message(text))
            .send()
            .await
            .map_err(reqwest::Error::without_url)?;
        let status: u16 = answer.status().as_u16();
        if answer.status().is_success() {
            return Ok(());
        }
        let body: Option<String> = http::read_body(answer)
            .await
            .map_err(reqwest::Error::without_url)?;
        let refusal: Refusal = body
            .and_then(|body| serde_json::from_str(&body).ok())
            .unwrap_or_default();
        if status == TOO_MANY_REQUESTS {
            let wait: Option<Duration> = refusal.parameters.retry_after.map(Duration::from_secs);
            return Err(MessageFailure::TooMany(wait.unwrap_or(DEFAULT_WAIT)));
        }
        Err(MessageFailure::Status {
            status,
            why: snippet(&refusal.description),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_conversation_is_a_number_and_a_channel_a_name() {
        crate::integrations::choose_tls_provider();
        for (chat_id, sent) in [("-1001", json!(-1001)), ("@news", json!("@news"))] {
            let telegram = Telegram::new(TELEGRAM_URL, Secret::new("1:KEY"), chat_id).unwrap();
            let expected = json!({
                "chat_id": sent,
                "text": "<b>a</b>",
                "link_preview_options": { "is_disabled": true },
            });
            assert_eq!(telegram.message("<b>a</b>"), expected);
        }
    }
}
