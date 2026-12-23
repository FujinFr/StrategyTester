// Each test file uses a different part of this module: unused items are expected.
#![allow(dead_code)]

//! Shared by the integration tests: an in-memory sink and a fake PumpPortal server; the fake
//! Helius server and the fake snapshot storage of the curve-feed tests live in `helius` and
//! `snapshots`.

pub mod helius;
pub mod snapshots;

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::{DateTime, Utc};
use futures_util::{SinkExt, StreamExt};
use memecoin_worker::config::Secret;
use memecoin_worker::handlers::{IngestConfig, SINK_TIMEOUT};
use memecoin_worker::integrations::pumpportal::NewTokenEvent;
use memecoin_worker::repositories::{RecordOutcome, SinkError, TokenSink};
use memecoin_worker::services::BreakerConfig;
use mongodb::{Client, Database};
use tokio::net::TcpListener;
use tokio_tungstenite::accept_async;
use tokio_tungstenite::tungstenite::Message;

/// A throw-away MongoDB database with NO collection yet (needs `MONGODB_TEST_URI`).
pub async fn empty_database(test: &str) -> Database {
    let uri = std::env::var("MONGODB_TEST_URI").expect("set MONGODB_TEST_URI to run this test");
    let client = Client::with_uri_str(uri).await.unwrap();
    let unique = Utc::now().timestamp_nanos_opt().unwrap();
    client.database(&format!("worker_it_{test}_{unique}"))
}

/// What the fake storage keeps per mint: the event and the instant it was received.
pub type Stored = HashMap<String, (NewTokenEvent, DateTime<Utc>)>;

/// Fake storage: one entry per mint, like the real `tokens` collection with its unique index.
///
/// `Arc<Mutex<..>>`: `Arc` lets the test and the loop both hold the same map (shared ownership,
/// reference-counted), `Mutex` makes the access exclusive. Cloning a `FakeSink` clones the `Arc`,
/// not the map.
#[derive(Clone, Default)]
pub struct FakeSink {
    pub tokens: Arc<Mutex<Stored>>,
}

impl FakeSink {
    pub fn count(&self) -> usize {
        self.tokens.lock().unwrap().len()
    }
}

impl TokenSink for FakeSink {
    async fn record(
        &self,
        event: &NewTokenEvent,
        received_at: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        let mut tokens = self.tokens.lock().unwrap();
        if tokens.contains_key(&event.mint) {
            return Ok(RecordOutcome::AlreadyKnown);
        }
        tokens.insert(event.mint.clone(), (event.clone(), received_at));
        Ok(RecordOutcome::Inserted)
    }
}

/// A sink that always fails: the loop must log and keep reading.
#[derive(Clone, Default)]
pub struct BrokenSink {
    pub calls: Arc<AtomicUsize>,
}

/// A sink that fails its first `fail_first` calls, then behaves like [`FakeSink`]
/// (a database that blinks: a failover, a dropped connection).
#[derive(Clone)]
pub struct FlakySink {
    pub inner: FakeSink,
    pub calls: Arc<AtomicUsize>,
    pub fail_first: usize,
}

impl FlakySink {
    pub fn new(fail_first: usize) -> Self {
        Self {
            inner: FakeSink::default(),
            calls: Arc::default(),
            fail_first,
        }
    }
}

impl TokenSink for FlakySink {
    async fn record(
        &self,
        event: &NewTokenEvent,
        received_at: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        let call = self.calls.fetch_add(1, Ordering::SeqCst);
        if call < self.fail_first {
            return Err(SinkError::transient("temporary failure"));
        }
        self.inner.record(event, received_at).await
    }
}

/// A sink that never answers (a database that hangs).
#[derive(Clone, Default)]
pub struct HangingSink {
    pub calls: Arc<AtomicUsize>,
}

impl TokenSink for HangingSink {
    async fn record(
        &self,
        _: &NewTokenEvent,
        _: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        std::future::pending().await
    }
}

/// A sink that refuses every token as a bad document (not a database failure).
#[derive(Clone, Default)]
pub struct RejectingSink {
    pub calls: Arc<AtomicUsize>,
}

impl TokenSink for RejectingSink {
    async fn record(
        &self,
        _: &NewTokenEvent,
        _: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        Err(SinkError::rejected("document failed validation"))
    }
}

impl TokenSink for BrokenSink {
    async fn record(
        &self,
        _: &NewTokenEvent,
        _: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        Err(SinkError::transient("database is down"))
    }
}

/// One scripted answer of a [`ScriptedSink`].
#[derive(Clone, Copy, Debug)]
pub enum Answer {
    /// The database fails (transient: retried, counted by the breaker).
    Fail,
    /// The database refuses this token (not retried, says the database answers).
    Refuse,
}

/// A sink that plays `script`, one answer per call, then behaves like [`FakeSink`].
#[derive(Clone)]
pub struct ScriptedSink {
    pub inner: FakeSink,
    pub calls: Arc<AtomicUsize>,
    pub script: Arc<Vec<Answer>>,
}

impl ScriptedSink {
    pub fn new(script: Vec<Answer>) -> Self {
        Self {
            inner: FakeSink::default(),
            calls: Arc::default(),
            script: Arc::new(script),
        }
    }
}

impl TokenSink for ScriptedSink {
    async fn record(
        &self,
        event: &NewTokenEvent,
        received_at: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        let call = self.calls.fetch_add(1, Ordering::SeqCst);
        match self.script.get(call) {
            Some(Answer::Fail) => Err(SinkError::transient("database is down")),
            Some(Answer::Refuse) => Err(SinkError::rejected("document failed validation")),
            None => self.inner.record(event, received_at).await,
        }
    }
}

/// A base58-shaped 44-character address, different for each `n`.
pub fn address(n: u32) -> String {
    let alphabet = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    let digits = (1..44).map(|i| alphabet[((n as usize + 1) * (i + 7)) % alphabet.len()] as char);
    // a low first digit: 44 random ones can be more than the 32 bytes of an address
    std::iter::once('2').chain(digits).collect()
}

pub fn create_event(n: u32) -> String {
    format!(
        r#"{{"txType":"create","mint":"{}","traderPublicKey":"{}","name":"Token {n}","symbol":"T{n}","initialBuy":1.5,"pool":"pump"}}"#,
        address(n),
        address(1_000 + n)
    )
}

pub fn config_for(addr: SocketAddr) -> IngestConfig {
    IngestConfig {
        url: Secret::new(format!("ws://{addr}")),
        reconnect_min: Duration::from_millis(20),
        reconnect_max: Duration::from_millis(80),
        idle_timeout: Duration::from_secs(5),
        healthy_after: Duration::from_secs(30),
        // Off unless a test is about it: a breaker opening in another test would skip tokens.
        sink_breaker: BreakerConfig {
            open_after: u32::MAX,
            cooldown: Duration::from_secs(60),
        },
        sink_timeout: SINK_TIMEOUT,
    }
}

/// What the fake server does with one accepted connection.
pub enum Script {
    /// Send these text messages, then hold the connection open until the client leaves.
    SendAndHold(Vec<String>),
    /// Send these text messages, then drop the connection (a network cut).
    SendAndDrop(Vec<String>),
    /// Wait, then send these text messages and hold the connection open.
    WaitThenHold(Duration, Vec<String>),
}

/// A local websocket server on 127.0.0.1 playing one `Script` per incoming connection, in order.
/// Returns its address and every text message the client sent (one subscription per connection
/// is expected, nothing else).
pub async fn fake_server(scripts: Vec<Script>) -> (SocketAddr, Arc<Mutex<Vec<String>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let subscriptions = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&subscriptions);
    tokio::spawn(async move {
        for script in scripts {
            let Ok((stream, _)) = listener.accept().await else {
                return;
            };
            let Ok(mut ws) = accept_async(stream).await else {
                continue;
            };
            // First message of every connection must be the subscription.
            if let Some(Ok(Message::Text(text))) = ws.next().await {
                seen.lock().unwrap().push(text.to_string());
            }
            let script = match script {
                Script::WaitThenHold(delay, messages) => {
                    tokio::time::sleep(delay).await;
                    Script::SendAndHold(messages)
                }
                other => other,
            };
            match script {
                Script::SendAndHold(messages) => {
                    for message in messages {
                        // The client may already have left (size limit): not an error here.
                        if ws.send(Message::text(message)).await.is_err() {
                            break;
                        }
                    }
                    // Hold until the client closes or drops, recording EVERYTHING it sends: a
                    // second client message (a paid subscription, say) would show up in the test.
                    while let Some(Ok(frame)) = ws.next().await {
                        if let Message::Text(text) = frame {
                            seen.lock().unwrap().push(text.to_string());
                        }
                    }
                }
                Script::SendAndDrop(messages) => {
                    for message in messages {
                        // The client may already have left (size limit): not an error here.
                        if ws.send(Message::text(message)).await.is_err() {
                            break;
                        }
                    }
                    drop(ws); // no Close frame: an abrupt cut
                }
                Script::WaitThenHold(..) => unreachable!("turned into SendAndHold above"),
            }
        }
    });
    (addr, subscriptions)
}

/// Polls `condition` for up to 5 seconds (tests wait for effects, not for fixed delays).
pub async fn wait_until(mut condition: impl FnMut() -> bool) {
    for _ in 0..250 {
        if condition() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("condition not reached within 5 s");
}
