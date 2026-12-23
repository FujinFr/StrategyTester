//! What the paper loop needs from the database. A trait, so the loop is tested without one.

use std::future::Future;

use memecoin_core::{CurvePoint, PaperOutcome};

use super::{PaperSignal, PaperStoreError, SaveOutcome};

/// MongoDB in production, an in-memory fake in tests. `save` must be repeatable.
pub trait PaperStorage {
    /// The signals whose stored position is still open, to go on after a restart.
    fn open_signals(
        &self,
    ) -> impl Future<Output = Result<Vec<PaperSignal>, PaperStoreError>> + Send;

    /// The curve of `mint` for `from <= at <= to` (Unix seconds), oldest first.
    fn points(
        &self,
        mint: &str,
        from: u64,
        to: u64,
    ) -> impl Future<Output = Result<Vec<CurvePoint>, PaperStoreError>> + Send;

    fn save(
        &self,
        signal: &PaperSignal,
        outcome: &PaperOutcome,
    ) -> impl Future<Output = Result<SaveOutcome, PaperStoreError>> + Send;
}
