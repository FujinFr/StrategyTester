//! X's public oEmbed endpoint: does a tweet exist, who wrote it, what does it say (spec § 4, § 10.3).
//! No key, no account; the only outbound HTTP call of the worker.
//!
//! ```text
//!  200 + known shape ──────────────────────────► Found {author, text}
//!  404 ──► is a tweet known to exist still served? ── yes ──► NotFound
//!                                                  └─ no ───► Unavailable (the endpoint moved, not the tweet)
//!  anything else (429, 5xx, redirect, timeout…) ─► Unavailable
//! ```
//!
//! Doc: <https://docs.x.com/x-for-websites/oembed-api>

mod answer;

use std::future::Future;
use std::time::Duration;

use memecoin_core::{Handle, Lookup, TweetRef};
use reqwest::redirect::Policy;
use reqwest::{Client, Response, StatusCode};
use tracing::warn;

pub use answer::parse_answer;

/// Address of the endpoint (`publish.twitter.com` redirects here).
pub const OEMBED_URL: &str = "https://publish.x.com/oembed";

const TIMEOUT: Duration = Duration::from_secs(10);
/// A real answer is about 1 kB: a longer body is not one, and is not read.
const MAX_BODY_BYTES: usize = 64 * 1024;
/// The first tweet ever, served since 2006: a 404 for it says that the endpoint is broken.
const WITNESS: TweetRef = TweetRef {
    id: 20,
    handle: None,
};

/// Asks X about a tweet: oEmbed in production, a fake in tests. Never fails: no answer is an answer.
pub trait TweetLookup {
    fn lookup(&self, tweet: &TweetRef) -> impl Future<Output = Lookup> + Send;
}

#[derive(Debug, Clone)]
pub struct OembedClient {
    http: Client,
    url: String,
}

impl OembedClient {
    /// `url` is [`OEMBED_URL`], or a local server in the tests.
    pub fn new(url: impl Into<String>) -> Result<Self, reqwest::Error> {
        let http: Client = Client::builder()
            .timeout(TIMEOUT)
            .redirect(Policy::none())
            .build()?;
        Ok(Self {
            http,
            url: url.into(),
        })
    }

    async fn ask(&self, tweet: &TweetRef) -> Reply {
        match self.request(tweet).await {
            Ok(reply) => reply,
            Err(e) => {
                warn!(error = %e, "X did not answer");
                Reply::Unusable
            }
        }
    }

    async fn request(&self, tweet: &TweetRef) -> Result<Reply, reqwest::Error> {
        let url: String = tweet.canonical_url();
        let query = [("url", url.as_str()), ("omit_script", "1"), ("dnt", "true")];
        let response: Response = self.http.get(&self.url).query(&query).send().await?;
        match response.status() {
            StatusCode::NOT_FOUND => Ok(Reply::NotFound),
            StatusCode::OK => Ok(read_body(response)
                .await?
                .and_then(|body| parse_answer(&body))
                .map_or_else(unexpected_shape, |(author, text)| Reply::Tweet {
                    author,
                    text,
                })),
            status => {
                warn!(%status, "X refused to answer");
                Ok(Reply::Unusable)
            }
        }
    }
}

impl TweetLookup for OembedClient {
    async fn lookup(&self, tweet: &TweetRef) -> Lookup {
        match self.ask(tweet).await {
            Reply::Tweet { author, text } => Lookup::Found { author, text },
            Reply::Unusable => Lookup::Unavailable,
            Reply::NotFound => match self.ask(&WITNESS).await {
                Reply::Tweet { .. } => Lookup::NotFound,
                Reply::NotFound | Reply::Unusable => {
                    warn!("X answers 404 to everything: did the oEmbed address change?");
                    Lookup::Unavailable
                }
            },
        }
    }
}

/// One HTTP answer. Not yet a [`Lookup`]: a single 404 proves nothing.
enum Reply {
    Tweet { author: Handle, text: String },
    NotFound,
    Unusable,
}

fn unexpected_shape() -> Reply {
    warn!("X answered 200 with an unexpected body");
    Reply::Unusable
}

/// The body, `None` when it is too long or not UTF-8. Read piece by piece: a length announced by the server proves nothing.
async fn read_body(mut response: Response) -> Result<Option<String>, reqwest::Error> {
    let mut body: Vec<u8> = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if body.len() + chunk.len() > MAX_BODY_BYTES {
            return Ok(None);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(String::from_utf8(body).ok())
}
