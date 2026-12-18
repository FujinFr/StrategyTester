//! Solana JSON-RPC pubsub (websocket) messages: what the worker sends and the pure parser of what
//! it receives. Same protocol on Helius and on the public endpoint. No socket here (W5 owns it).
//!
//! ```text
//!  worker ── subscribe_request(id, account)─────────► RPC  {"method":"accountSubscribe",…}
//!         ◄── {"result":<sub>,"id":id} ─────────────────  Incoming::SubscribeAck
//!         ◄── {"method":"accountNotification",…} ───────  Incoming::Account(AccountUpdate)
//!  worker ── unsubscribe_request(id, sub) ──────────►     {"method":"accountUnsubscribe",…}
//!         ◄── {"result":true,"id":id} ──────────────────  Incoming::UnsubscribeAck
//!         ◄── {"error":{code,message},"id":…} ──────────  Incoming::RpcError
//! ```
//!
//! Read-only: these are subscriptions to account changes, never a transaction.

pub mod messages;

pub use messages::{
    AccountUpdate, Incoming, MAX_ACCOUNT_DATA_BYTES, MAX_FRAME_BYTES, PubsubError, parse_incoming,
    subscribe_request, unsubscribe_request,
};
