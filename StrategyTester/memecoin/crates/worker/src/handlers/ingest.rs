//! The ingestion loop: connect, subscribe, read, hand tokens to the sink, reconnect on failure,
//! stop cleanly when asked.
//!
//! ```text
//!  run_ingestion ── loop ──► run_session ──► connect ─► send subscribeNewToken ─► read loop
//!        ▲                        │                                        │
//!        │   wait (backoff+jitter)│◄── Closed / Failed ────────────────────┤ text → parse → sink
//!        └────────────────────────┘                                        │ Ping/Pong → automatic
//!                         CancellationToken ── Cancelled ◄─────────────────┘ (select! on every wait)
//! ```

use std::time::Duration;

use backon::{BackoffBuilder, ExponentialBackoff, ExponentialBuilder};
use chrono::DateTime;
use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use tokio::time::{Instant, sleep, timeout, timeout_at};
use tokio_tungstenite::connect_async_with_config;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_util::sync::CancellationToken;
use tracing::{debug, error, info, warn};

use crate::config::Secret;
use crate::integrations::pumpportal::NewTokenEvent;
use crate::integrations::pumpportal::{ParseError, parse_new_token};
use crate::repositories::{RecordOutcome, SinkError, TokenSink};
use crate::services::{BreakerConfig, Gate, SinkBreaker};

/// The ONLY subscription the worker sends: new tokens, which is free.
/// `subscribeTokenTrade` is metered (0.01 SOL per 10 000 events) and must never be sent here.
pub const SUBSCRIBE_NEW_TOKEN: &str = r#"{"method":"subscribeNewToken"}"#;

/// Longest websocket message read (the default of the library is 64 MiB: far too generous
/// for a one-token JSON event).
const MAX_MESSAGE_BYTES: usize = 256 * 1024;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const CLOSE_TIMEOUT: Duration = Duration::from_secs(2);
/// Longest a single token write may take before it is abandoned, retries included. With the
/// driver's 5 s server selection, a dead database is usually cut here, before the last attempt.
pub const SINK_TIMEOUT: Duration = Duration::from_secs(10);
/// How many times a token write is tried in all (the first try plus the retries): a database
/// that blinks (failover, dropped connection) must not lose a token, but the read loop must
/// not wait long either. After the last failure the token is dropped, by decision.
pub const SINK_ATTEMPTS: usize = 3;
const SINK_RETRY_MIN: Duration = Duration::from_millis(100);
const SINK_RETRY_MAX: Duration = Duration::from_secs(1);

/// Everything the loop needs. The URL is a [`Secret`]: it can carry an API key.
#[derive(Debug, Clone)]
pub struct IngestConfig {
    pub url: Secret,
    /// First reconnection wait, and the ceiling of the growing wait (jitter is added on top).
    pub reconnect_min: Duration,
    pub reconnect_max: Duration,
    /// No message at all for this long = a dead connection: close it and reconnect.
    pub idle_timeout: Duration,
    /// A session that lasted at least this long was healthy: the next wait starts small again.
    /// Without it, a server that accepts then drops us at once would be hammered at the
    /// minimum delay forever (PumpPortal times out clients that reconnect too eagerly).
    pub healthy_after: Duration,
    /// When to stop waiting on a database that keeps failing (see [`crate::services::BreakerConfig`]).
    pub sink_breaker: BreakerConfig,
    /// Longest one token write may take, retries included ([`SINK_TIMEOUT`] in production).
    pub sink_timeout: Duration,
}

/// How a session ended (the reason is a plain string: it is only logged).
#[derive(Debug)]
enum SessionEnd {
    Cancelled,
    Closed,
    Failed(String),
}

impl SessionEnd {
    /// Short reason for the log line.
    fn reason(&self) -> &str {
        match self {
            SessionEnd::Cancelled => "cancelled",
            SessionEnd::Closed => "closed by the server",
            SessionEnd::Failed(why) => why,
        }
    }
}

/// Runs until `cancel` is triggered. Never returns an error: every failure is retried.
///
/// `sink` is borrowed (`&S`), not owned: the caller keeps it, and `S` is a generic parameter
/// resolved at compile time (no `dyn`, no heap indirection).
pub async fn run_ingestion<S: TokenSink>(
    config: &IngestConfig,
    sink: &S,
    cancel: &CancellationToken,
) {
    let mut backoff = new_backoff(config);
    // Outlives the sessions: reconnecting to the websocket does not repair the database.
    let mut breaker = SinkBreaker::new(config.sink_breaker);
    loop {
        let started = Instant::now();
        let end = run_session(config, sink, &mut breaker, cancel).await;
        if matches!(end, SessionEnd::Cancelled) {
            info!("ingestion stopped");
            return;
        }
        if started.elapsed() >= config.healthy_after {
            backoff = new_backoff(config);
        }
        // The iterator never ends (`without_max_times`); the fallback only satisfies the type.
        let delay = backoff.next().unwrap_or(config.reconnect_max);
        warn!(
            reason = end.reason(),
            wait_ms = delay.as_millis() as u64,
            "disconnected, will reconnect"
        );
        tokio::select! {
            () = cancel.cancelled() => { info!("ingestion stopped"); return; }
            () = sleep(delay) => {}
        }
    }
}

/// An endless sequence of waits: min, ×2, ×2 … capped at max, each with random jitter.
fn new_backoff(config: &IngestConfig) -> impl Iterator<Item = Duration> + use<> {
    ExponentialBuilder::default()
        .with_min_delay(config.reconnect_min)
        .with_max_delay(config.reconnect_max)
        .with_jitter()
        .without_max_times()
        .build()
}

fn socket_limits() -> WebSocketConfig {
    WebSocketConfig::default()
        .max_message_size(Some(MAX_MESSAGE_BYTES))
        .max_frame_size(Some(MAX_MESSAGE_BYTES))
}

/// One connection, from connect to the end. `select!` waits for several futures at once and
/// continues with the first one that completes; here it is always "the thing I wait for" versus
/// "the cancellation token".
async fn run_session<S: TokenSink>(
    config: &IngestConfig,
    sink: &S,
    breaker: &mut SinkBreaker,
    cancel: &CancellationToken,
) -> SessionEnd {
    let connecting = timeout(
        CONNECT_TIMEOUT,
        connect_async_with_config(config.url.expose(), Some(socket_limits()), false),
    );
    let mut ws = tokio::select! {
        () = cancel.cancelled() => return SessionEnd::Cancelled,
        result = connecting => match result {
            Ok(Ok((ws, _response))) => ws,
            Ok(Err(e)) => return SessionEnd::Failed(format!("connect: {e}")),
            Err(_) => return SessionEnd::Failed("connect: timeout".to_owned()),
        },
    };

    if let Err(e) = ws.send(Message::text(SUBSCRIBE_NEW_TOKEN)).await {
        return SessionEnd::Failed(format!("subscribe: {e}"));
    }
    info!("connected and subscribed to new tokens");

    // Instant of the last TEXT message. Pings and pongs do not count: a server that keeps the
    // connection alive but sends no data (dead subscription) must still trigger a reconnection.
    let mut last_text = Instant::now();
    loop {
        // `timeout_at` wraps the read: `Err(_)` = no text message before the deadline.
        // `biased;` polls the branches in order: shutdown wins over a flood of messages.
        let next = tokio::select! {
            biased;
            () = cancel.cancelled() => {
                // Say goodbye politely, but never wait long for an answer.
                let _ = timeout(CLOSE_TIMEOUT, ws.close(None)).await;
                return SessionEnd::Cancelled;
            }
            next = timeout_at(last_text + config.idle_timeout, ws.next()) => next,
        };
        match next {
            Err(_) => return SessionEnd::Failed("idle timeout".to_owned()),
            Ok(None) => return SessionEnd::Closed,
            Ok(Some(Err(e))) => return SessionEnd::Failed(format!("read: {e}")),
            Ok(Some(Ok(Message::Text(text)))) => {
                last_text = Instant::now();
                // Taken here, at reception, not after any waiting on the database.
                let received_at = Utc::now();
                // The write is bounded and cancellable: a database that does not answer must
                // neither block shutdown nor freeze the socket for long. Cutting an upsert is
                // safe: it is idempotent, and the token is lost only if it was never stored.
                tokio::select! {
                    biased;
                    () = cancel.cancelled() => {
                        let _ = timeout(CLOSE_TIMEOUT, ws.close(None)).await;
                        return SessionEnd::Cancelled;
                    }
                    outcome = timeout(config.sink_timeout, handle_text(text.as_str(), sink, breaker, received_at)) => {
                        if outcome.is_err() {
                            error!("sink did not answer in time: token dropped");
                            note_lost_token(breaker);
                        }
                    }
                }
            }
            Ok(Some(Ok(Message::Close(_)))) => return SessionEnd::Closed,
            // Ping/Pong are answered by the library; binary frames are not part of this feed.
            Ok(Some(Ok(Message::Binary(bytes)))) => {
                warn!(len = bytes.len(), "ignoring an unexpected binary message");
            }
            Ok(Some(Ok(_))) => {}
        }
    }
}

/// Writes one token, retrying a failed write a couple of times (short exponential wait).
/// Safe because every sink is idempotent per mint: a write that actually went through but whose
/// answer was lost is recognised as `AlreadyKnown` on the retry.
async fn record_with_retry<S: TokenSink>(
    sink: &S,
    event: &NewTokenEvent,
    received_at: DateTime<Utc>,
) -> Result<RecordOutcome, SinkError> {
    let mut waits: ExponentialBackoff = ExponentialBuilder::default()
        .with_min_delay(SINK_RETRY_MIN)
        .with_max_delay(SINK_RETRY_MAX)
        .with_max_times(SINK_ATTEMPTS - 1)
        .build();
    loop {
        match sink.record(event, received_at).await {
            // A refused document gets the same answer every time: no retry.
            Err(e) if e.transient => match waits.next() {
                Some(wait) => {
                    warn!(mint = %event.mint, error = %e, "token write failed, retrying");
                    sleep(wait).await;
                }
                None => return Err(e),
            },
            done => return done,
        }
    }
}

/// One text message: parse, then record. Nothing here can stop the loop: a bad message is
/// logged and dropped, a failing sink is logged and the next message is still read.
/// `received_at` is the instant the message arrived (never the instant the write starts).
async fn handle_text<S: TokenSink>(
    text: &str,
    sink: &S,
    breaker: &mut SinkBreaker,
    received_at: DateTime<Utc>,
) {
    let event = match parse_new_token(text) {
        Ok(event) => event,
        // The server confirming the subscription is normal traffic, not an anomaly. Untrusted
        // text: already cleaned by the parser, and logged with `?` (quoted, escaped) anyway.
        Err(ParseError::Notice(notice)) => {
            info!(notice = ?notice, "server notice");
            return;
        }
        // `{:?}` on the error: quotes and escapes the untrusted text, no log-line forging.
        Err(e) => {
            warn!(error = ?e, "ignoring an unusable message");
            return;
        }
    };
    if breaker.gate(Instant::now()) == Gate::Skip {
        debug!(mint = %event.mint, "database failing a moment ago: token skipped");
        return;
    }
    match record_with_retry(sink, &event, received_at).await {
        Ok(outcome) => {
            note_database_answered(breaker);
            match outcome {
                RecordOutcome::Inserted => {
                    info!(mint = %event.mint, symbol = ?event.symbol, "new token")
                }
                RecordOutcome::AlreadyKnown => debug!(mint = %event.mint, "token already known"),
            }
        }
        Err(e) => {
            error!(mint = %event.mint, error = %e, transient = e.transient, "token not recorded");
            // Only a failing database feeds the breaker. A refused token proves the database
            // answers: it closes the breaker like a success (a refused probe must not leave the
            // count of lost tokens at the threshold, where the next single failure reopens it).
            if e.transient {
                note_lost_token(breaker);
            } else {
                note_database_answered(breaker);
            }
        }
    }
}

/// The database answered (a write, or a refusal of this token): closes the breaker, and reports
/// once how many tokens were skipped while it was open.
fn note_database_answered(breaker: &mut SinkBreaker) {
    let skipped: u64 = breaker.on_success();
    if skipped > 0 {
        warn!(
            skipped,
            "database answers again: tokens skipped while it was failing"
        );
    }
}

/// A token was lost: feeds the breaker, and says so (with the tokens skipped so far) each time it opens.
fn note_lost_token(breaker: &mut SinkBreaker) {
    if breaker.on_failure(Instant::now()) {
        // At `warn` on each (re)opening, so a long outage shows how many tokens it has cost so far.
        warn!(
            skipped_so_far = breaker.skipped_so_far(),
            "database keeps failing: new tokens are skipped without waiting, then one write is retried"
        );
    }
}
