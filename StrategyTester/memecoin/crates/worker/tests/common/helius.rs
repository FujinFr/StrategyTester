//! A fake Helius websocket server and the frames it speaks, for the curve-feed tests.
//!
//! It answers like the real one (checked on live frames, 2026-12-17): `accountSubscribe` gets
//! `{"result": <subscription>, "id": <id>}`, `accountUnsubscribe` gets `{"result": true, …}`, and
//! the test pushes the `accountNotification` frames itself. It records every text frame the
//! client sends, so a test can prove which methods went on the wire.

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use futures_util::{SinkExt, StreamExt};
use memecoin_core::CurveState;
use memecoin_worker::config::Secret;
use memecoin_worker::handlers::{FeedConfig, StartRequest, WRITE_QUEUE, WRITE_TIMEOUT};
use memecoin_worker::integrations::pumpfun::{DecodedCurve, PUMP_PROGRAM_ID, decode_bonding_curve};
use serde_json::{Value, json};
use tokio::net::TcpListener;
use tokio::sync::mpsc;
use tokio_tungstenite::accept_async;
use tokio_tungstenite::tungstenite::Message;

use super::{address, wait_until};

/// The 206 bytes of a real SOL curve (`getAccountInfo`, 2026-12-17, slot 482614560): the same
/// payload as the live notification in `solana_pubsub/messages_tests.rs`.
const LIVE_CURVE_BASE64: &str = "F7f4N2DYrGD02HzE9s0DAHvlq/8GAAAA9EBqeGXPAgB7OYgDAAAAAACAxqR+jQMAAF2jjxgE/Wwt2Jg2WR6pTFqJ5pO/zaMpf9HInk5gBUR+AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABytgIAAAAAABOXCAAAAAAAAACsI/wGAAAAAAAAAAAAAAAAAAAAAAAAACAdxBwAAAAAXaOPGAT9bC3YmDZZHqlMWonmk7/Noyl/0cieTmAFRH4=";
/// Offsets in the account (spec § layout): `virtual_token_reserves` and `complete`.
const VIRTUAL_TOKEN_RESERVES_AT: usize = 8;
const COMPLETE_AT: usize = 48;
/// First subscription id the fake hands out.
const FIRST_SUBSCRIPTION: u64 = 1_000;

/// The account bytes of the real curve with `virtual_token_reserves` replaced: two different
/// values are two different states, the same value twice is the same state.
pub fn curve_account(virtual_token_reserves: u64, complete: bool) -> Vec<u8> {
    let mut data = STANDARD.decode(LIVE_CURVE_BASE64).unwrap();
    data[VIRTUAL_TOKEN_RESERVES_AT..VIRTUAL_TOKEN_RESERVES_AT + 8]
        .copy_from_slice(&virtual_token_reserves.to_le_bytes());
    data[COMPLETE_AT] = u8::from(complete);
    data
}

/// What the worker must decode from [`curve_account`].
pub fn curve_state(virtual_token_reserves: u64, complete: bool) -> CurveState {
    match decode_bonding_curve(&curve_account(virtual_token_reserves, complete)) {
        Ok(DecodedCurve::Sol(state)) => state,
        other => panic!("the fixture must decode as a SOL curve, got {other:?}"),
    }
}

/// An `accountNotification` frame in the shape Helius sends.
pub fn notification(subscription: u64, slot: u64, data: &[u8]) -> String {
    json!({
        "jsonrpc": "2.0",
        "method": "accountNotification",
        "params": {
            "result": {
                "context": { "slot": slot },
                "value": {
                    "lamports": 60_860_050u64,
                    "data": [STANDARD.encode(data), "base64"],
                    "owner": PUMP_PROGRAM_ID,
                    "executable": false,
                    "rentEpoch": 18_446_744_073_709_551_615u64,
                    "space": data.len(),
                }
            },
            "subscription": subscription,
        }
    })
    .to_string()
}

/// What the fake does besides acknowledging.
#[derive(Default)]
pub struct HeliusOptions {
    /// Subscribe to these addresses → answer with this JSON-RPC error code instead of an ack.
    pub refuse: HashMap<String, i64>,
}

#[derive(Default)]
struct Recorded {
    received: Vec<String>,
    /// address → subscription id given.
    subscriptions: HashMap<String, u64>,
    unsubscribed: Vec<u64>,
    refused: usize,
}

/// A local websocket server on 127.0.0.1 that accepts ONE connection and lives until it closes.
pub struct FakeHelius {
    pub addr: SocketAddr,
    recorded: Arc<Mutex<Recorded>>,
    commands: mpsc::UnboundedSender<Command>,
}

/// What the test asks the server to do.
enum Command {
    Send(String),
    /// Close the connection with a Close frame.
    Close,
}

impl FakeHelius {
    pub async fn start(options: HeliusOptions) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let recorded = Arc::new(Mutex::new(Recorded::default()));
        let (commands, mut to_do) = mpsc::unbounded_channel::<Command>();
        let state = Arc::clone(&recorded);
        tokio::spawn(async move {
            let Ok((stream, _)) = listener.accept().await else {
                return;
            };
            let Ok(mut ws) = accept_async(stream).await else {
                return;
            };
            let mut next_subscription = FIRST_SUBSCRIPTION;
            loop {
                tokio::select! {
                    frame = ws.next() => match frame {
                        Some(Ok(Message::Text(text))) => {
                            let answer = answer_to(text.as_str(), &options, &state, &mut next_subscription);
                            if let Some(answer) = answer
                                && ws.send(Message::text(answer)).await.is_err()
                            {
                                return;
                            }
                        }
                        Some(Ok(_)) => {}
                        _ => return,
                    },
                    command = to_do.recv() => match command {
                        Some(Command::Send(frame)) => {
                            if ws.send(Message::text(frame)).await.is_err() {
                                return;
                            }
                        }
                        Some(Command::Close) => {
                            let _ = ws.close(None).await;
                            return;
                        }
                        None => return,
                    },
                }
            }
        });
        Self {
            addr,
            recorded,
            commands,
        }
    }

    pub fn url(&self) -> String {
        format!("ws://{}", self.addr)
    }

    /// Sends a frame to the client as is.
    pub fn push(&self, frame: impl Into<String>) {
        let _ = self.commands.send(Command::Send(frame.into()));
    }

    /// Closes the connection, like a server that goes away.
    pub fn close(&self) {
        let _ = self.commands.send(Command::Close);
    }

    /// Every text frame the client sent, in order.
    pub fn received(&self) -> Vec<String> {
        self.recorded.lock().unwrap().received.clone()
    }

    /// The `method` of every frame the client sent, in order.
    pub fn methods(&self) -> Vec<String> {
        self.received()
            .iter()
            .map(|frame| method_of(frame).unwrap_or_else(|| format!("<not a request: {frame}>")))
            .collect()
    }

    pub fn count_of(&self, method: &str) -> usize {
        self.methods().iter().filter(|m| *m == method).count()
    }

    /// Waits until the client subscribed to `address`; returns the subscription id given.
    pub async fn wait_subscription(&self, address: &str) -> u64 {
        wait_until(|| {
            self.recorded
                .lock()
                .unwrap()
                .subscriptions
                .contains_key(address)
        })
        .await;
        self.recorded.lock().unwrap().subscriptions[address]
    }

    pub fn unsubscribed(&self) -> Vec<u64> {
        self.recorded.lock().unwrap().unsubscribed.clone()
    }

    /// Waits until the client unsubscribed `subscription`.
    pub async fn wait_unsubscribed(&self, subscription: u64) {
        wait_until(|| self.unsubscribed().contains(&subscription)).await;
    }

    /// How many subscriptions were answered with an error so far.
    pub fn refused(&self) -> usize {
        self.recorded.lock().unwrap().refused
    }
}

fn method_of(frame: &str) -> Option<String> {
    let value: Value = serde_json::from_str(frame).ok()?;
    value.get("method")?.as_str().map(str::to_owned)
}

/// Records one client frame and builds the answer the real server would give.
fn answer_to(
    frame: &str,
    options: &HeliusOptions,
    state: &Mutex<Recorded>,
    next_subscription: &mut u64,
) -> Option<String> {
    let mut recorded = state.lock().unwrap();
    recorded.received.push(frame.to_owned());
    let value: Value = serde_json::from_str(frame).ok()?;
    let id = value.get("id")?.clone();
    let params = value.get("params")?.as_array()?;
    match value.get("method")?.as_str()? {
        "accountSubscribe" => {
            let address = params.first()?.as_str()?.to_owned();
            if let Some(code) = options.refuse.get(&address) {
                recorded.refused += 1;
                return Some(
                    json!({"jsonrpc":"2.0","error":{"code":code,"message":"Invalid Request: Invalid pubkey provided"},"id":id})
                        .to_string(),
                );
            }
            let subscription = *next_subscription;
            *next_subscription += 1;
            recorded.subscriptions.insert(address, subscription);
            Some(json!({"jsonrpc":"2.0","result":subscription,"id":id}).to_string())
        }
        "accountUnsubscribe" => {
            recorded.unsubscribed.push(params.first()?.as_u64()?);
            Some(json!({"jsonrpc":"2.0","result":true,"id":id}).to_string())
        }
        _ => None,
    }
}

/// A curve address and a mint, different for each `n`.
pub fn request(n: u32) -> StartRequest {
    StartRequest {
        mint: address(100 + n),
        address: address(n),
    }
}

pub fn feed_config(url: String) -> FeedConfig {
    FeedConfig {
        url: Secret::new(url),
        window: Duration::from_secs(60),
        max_live: 10,
        write_queue: WRITE_QUEUE,
        write_timeout: WRITE_TIMEOUT,
        drain_timeout: Duration::from_secs(2),
    }
}
