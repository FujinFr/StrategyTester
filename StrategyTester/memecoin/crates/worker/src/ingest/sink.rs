//! Where discovered tokens go. A trait, so the loop is tested without any database.

use std::future::Future;

use chrono::{DateTime, Utc};
use thiserror::Error;

use super::event::NewTokenEvent;

/// What the sink did with a token.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordOutcome {
    /// First time this mint is seen: a token was created.
    Inserted,
    /// The mint was already known: nothing changed (spec § 5.2, deduplication by mint).
    AlreadyKnown,
}

/// The sink could not store the token. Only the message travels: the loop just logs it, and
/// the driver's own error type stays inside the Mongo adapter.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
#[error("cannot record the token: {message}")]
pub struct SinkError {
    pub message: String,
}

/// A destination for discovered tokens: MongoDB in production, an in-memory fake in tests.
///
/// The method returns `impl Future + Send` (the `async fn` of a trait, with the `Send` promise
/// spelled out) so that a loop using the sink can be moved to another tokio thread.
/// Implementations must be **idempotent per mint**: recording the same mint twice stores one token.
pub trait TokenSink {
    /// `received_at` is the instant the worker got the event: PumpPortal sends no creation
    /// timestamp (see `NewTokenEvent`), so this is the closest instant we know.
    fn record(
        &self,
        event: &NewTokenEvent,
        received_at: DateTime<Utc>,
    ) -> impl Future<Output = Result<RecordOutcome, SinkError>> + Send;
}
