//! Where curve snapshots go. A trait, so the feed is tested without any database.

use std::future::Future;

use chrono::{DateTime, Utc};
use memecoin_core::CurveState;

use super::{WriteError, WriteOutcome};

/// A destination for curve snapshots: MongoDB in production, an in-memory fake in tests.
///
/// Like [`super::TokenSink`], the method returns `impl Future + Send` so the writer task can run
/// on any tokio thread. Implementations must be **idempotent per `{ mint, captured_at }`**: the
/// writer retries a failed write, and the retry of a write that actually went through must be a
/// `Duplicate`, not a second document.
pub trait SnapshotSink {
    /// `is_repeat`: the curve did not move, this is its last state again.
    fn write(
        &self,
        mint: &str,
        captured_at: DateTime<Utc>,
        state: &CurveState,
        is_repeat: bool,
    ) -> impl Future<Output = Result<WriteOutcome, WriteError>> + Send;
}
