//! Wire format of `accountSubscribe` / `accountUnsubscribe` and of the frames that answer them.
//!
//! Shapes checked on live frames (2026-12-17, see the tests): the ack carries the subscription id in
//! `result`, the unsubscribe ack `result: true`, a notification nests the account under
//! `params.result.value` with `data: [<base64>, "base64"]` and the slot under `params.result.context`.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Map, Value, json};
use thiserror::Error;

/// Largest account accepted from a notification. A Pump.fun curve is 206 bytes; the cap only stops
/// a hostile or broken frame from making the worker decode megabytes.
pub const MAX_ACCOUNT_DATA_BYTES: usize = 1024;
/// Largest frame parsed at all. A curve notification is about 600 bytes; anything far bigger is
/// refused before JSON parsing allocates it (W5 also caps the socket's message size).
pub const MAX_FRAME_BYTES: usize = 16 * 1024;
/// Base64 length of [`MAX_ACCOUNT_DATA_BYTES`] with padding: 4 chars per started 3-byte group.
/// It rounds up to a whole group, so the exact byte cap is checked again after decoding.
const MAX_ENCODED_CHARS: usize = MAX_ACCOUNT_DATA_BYTES.div_ceil(3) * 4;
/// A Solana address in base58 is 32 to 44 characters.
const ADDRESS_LEN: std::ops::RangeInclusive<usize> = 32..=44;
/// How much of an untrusted text (error message, unknown method) is kept, and so logged.
const SNIPPET_CHARS: usize = 120;
/// `confirmed`: about 1 s behind the tip, without the rollbacks `processed` can show (ADR-018).
const COMMITMENT: &str = "confirmed";
const ENCODING: &str = "base64";

/// A frame the worker understood.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Incoming {
    /// Answer to `accountSubscribe`: `subscription` names the stream in later notifications.
    SubscribeAck {
        id: u64,
        subscription: u64,
    },
    /// Answer to `accountUnsubscribe`.
    UnsubscribeAck {
        id: u64,
        unsubscribed: bool,
    },
    Account(AccountUpdate),
    /// The server refused a request. `id` is `None` when it could not read the request's id.
    RpcError {
        id: Option<u64>,
        code: i64,
        message: String,
    },
}

/// New state of a subscribed account.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountUpdate {
    pub subscription: u64,
    pub slot: u64,
    /// Program owning the account (base58): lets the caller check it is still the Pump.fun program.
    pub owner: String,
    /// Raw account bytes, already base64-decoded (at most [`MAX_ACCOUNT_DATA_BYTES`]).
    pub data: Vec<u8>,
}

/// Why a frame was not understood. None is fatal: the caller logs and reads the next frame.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum PubsubError {
    #[error("not valid JSON: {0}")]
    Malformed(String),
    #[error("frame too large: {len} bytes")]
    FrameTooLarge { len: usize },
    #[error("JSON but not an object")]
    NotAnObject,
    /// Neither an ack, an error nor an account notification; carries the method name, if it is text.
    #[error("unrecognised frame (method {0:?})")]
    Unrecognised(Option<String>),
    #[error("missing or invalid field `{0}`")]
    BadField(&'static str),
    #[error("unsupported data encoding {0:?}")]
    UnsupportedEncoding(String),
    /// `len` is the base64 length when refused before decoding, the byte count when refused after.
    #[error("account data too large ({len})")]
    DataTooLarge { len: usize },
    #[error("account data is not valid base64")]
    BadBase64,
}

/// `accountSubscribe` for one account, base64 data, `confirmed` commitment.
pub fn subscribe_request(id: u64, account: &str) -> String {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": "accountSubscribe",
        "params": [account, {"encoding": ENCODING, "commitment": COMMITMENT}],
    })
    .to_string()
}

/// `accountUnsubscribe` of a subscription id received in a [`Incoming::SubscribeAck`].
pub fn unsubscribe_request(id: u64, subscription: u64) -> String {
    json!({"jsonrpc": "2.0", "id": id, "method": "accountUnsubscribe", "params": [subscription]})
        .to_string()
}

/// Reads one websocket text frame. Pure: no clock, no network, no logging, never panics.
pub fn parse_incoming(text: &str) -> Result<Incoming, PubsubError> {
    if text.len() > MAX_FRAME_BYTES {
        return Err(PubsubError::FrameTooLarge { len: text.len() });
    }
    let value: Value =
        serde_json::from_str(text).map_err(|e| PubsubError::Malformed(snippet(&e.to_string())))?;
    let frame: &Map<String, Value> = value.as_object().ok_or(PubsubError::NotAnObject)?;

    if let Some(method) = frame.get("method") {
        return match method.as_str() {
            Some("accountNotification") => parse_notification(frame).map(Incoming::Account),
            other => Err(PubsubError::Unrecognised(other.map(snippet))),
        };
    }
    // Some gateways send `"error": null` next to a successful `result`: null is no error.
    if let Some(error) = frame.get("error").filter(|e| !e.is_null()) {
        return Ok(parse_error(frame, error));
    }
    if let Some(result) = frame.get("result") {
        return parse_ack(frame, result);
    }
    Err(PubsubError::Unrecognised(None))
}

fn parse_ack(frame: &Map<String, Value>, result: &Value) -> Result<Incoming, PubsubError> {
    let id = frame
        .get("id")
        .and_then(Value::as_u64)
        .ok_or(PubsubError::BadField("id"))?;
    match result {
        Value::Bool(unsubscribed) => Ok(Incoming::UnsubscribeAck {
            id,
            unsubscribed: *unsubscribed,
        }),
        Value::Number(number) => number
            .as_u64()
            .map(|subscription| Incoming::SubscribeAck { id, subscription })
            .ok_or(PubsubError::BadField("result")),
        _ => Err(PubsubError::BadField("result")),
    }
}

/// An error object is reported as is, even when partly malformed: losing it would hide the refusal.
fn parse_error(frame: &Map<String, Value>, error: &Value) -> Incoming {
    Incoming::RpcError {
        id: frame.get("id").and_then(Value::as_u64),
        code: error
            .get("code")
            .and_then(Value::as_i64)
            .unwrap_or_default(),
        message: snippet(
            error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or_default(),
        ),
    }
}

fn parse_notification(frame: &Map<String, Value>) -> Result<AccountUpdate, PubsubError> {
    let params: &Value = frame.get("params").ok_or(PubsubError::BadField("params"))?;
    let subscription = u64_at(params, "/subscription", "subscription")?;
    let slot = u64_at(params, "/result/context/slot", "slot")?;
    let account: &Value = params
        .pointer("/result/value")
        .filter(|v| v.is_object())
        .ok_or(PubsubError::BadField("value"))?;
    let owner = account
        .get("owner")
        .and_then(Value::as_str)
        .filter(|owner| ADDRESS_LEN.contains(&owner.len()))
        .ok_or(PubsubError::BadField("owner"))?;
    let data = decode_data(account.get("data").ok_or(PubsubError::BadField("data"))?)?;
    Ok(AccountUpdate {
        subscription,
        slot,
        owner: owner.to_owned(),
        data,
    })
}

fn u64_at(value: &Value, pointer: &str, field: &'static str) -> Result<u64, PubsubError> {
    value
        .pointer(pointer)
        .and_then(Value::as_u64)
        .ok_or(PubsubError::BadField(field))
}

/// `data` is `[<payload>, <encoding>]`. The size is checked on the encoded text, before decoding.
fn decode_data(data: &Value) -> Result<Vec<u8>, PubsubError> {
    let (Some(payload), Some(encoding)) = (
        data.get(0).and_then(Value::as_str),
        data.get(1).and_then(Value::as_str),
    ) else {
        return Err(PubsubError::BadField("data"));
    };
    if encoding != ENCODING {
        return Err(PubsubError::UnsupportedEncoding(snippet(encoding)));
    }
    if payload.len() > MAX_ENCODED_CHARS {
        return Err(PubsubError::DataTooLarge { len: payload.len() });
    }
    let bytes: Vec<u8> = STANDARD
        .decode(payload)
        .map_err(|_| PubsubError::BadBase64)?;
    if bytes.len() > MAX_ACCOUNT_DATA_BYTES {
        return Err(PubsubError::DataTooLarge { len: bytes.len() });
    }
    Ok(bytes)
}

/// First characters of untrusted text, for an error message. Control characters are dropped: the
/// text comes from the server and a newline would forge a log line.
// TODO: share with `integrations/pumpportal/new_token.rs::snippet` once #129 (which touches that file) is merged.
fn snippet(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(SNIPPET_CHARS)
        .collect()
}

#[cfg(test)]
#[path = "messages_tests.rs"]
mod tests;
