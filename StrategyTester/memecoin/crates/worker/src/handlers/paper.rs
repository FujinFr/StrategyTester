//! The paper trading loop: simulates every signal on the stored curves and stores the results.
//! It never signs nor sends a transaction.
//!
//! ```text
//!  signals ──► PaperDesk ── every 5 s, for each signal ──► points ─► simulate (core) ─► save
//!                 ▲                                                        │
//!                 └── open positions of the previous run        final result: signal dropped
//! ```
//!
//! The whole simulation is replayed at each tick from the stored snapshots: the memory holds no
//! price, so a restart goes on from the database.

use std::time::Duration;

use chrono::Utc;
use memecoin_core::{CurvePoint, PaperOutcome, ValidPaperConfig, simulate};
use tokio::sync::mpsc;
use tokio::time::MissedTickBehavior;
use tokio_util::sync::CancellationToken;
use tracing::{debug, error, info, warn};

use crate::repositories::{PaperSignal, PaperStorage, PaperStoreError, SaveOutcome};

/// Time between two passes over the signals.
pub const PAPER_TICK: Duration = Duration::from_secs(5);
/// One summary line per this many passes (a minute).
const TICKS_PER_SUMMARY: u64 = 12;

/// Runs until `cancel`. Stopping in the middle of a pass is safe: `save` completes what an earlier
/// one left half-written, and open positions are resumed at the next start. A signal not bought
/// yet is lost.
pub async fn run_paper<S: PaperStorage>(
    storage: S,
    config: ValidPaperConfig,
    mut signals: mpsc::Receiver<PaperSignal>,
    cancel: &CancellationToken,
) -> PaperStats {
    let mut desk: PaperDesk<S> = PaperDesk::new(storage, config);
    let mut ticks = tokio::time::interval(PAPER_TICK);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut passes: u64 = 0;
    loop {
        tokio::select! {
            _ = cancel.cancelled() => break,
            _ = ticks.tick() => {}
        }
        while let Ok(signal) = signals.try_recv() {
            desk.add(signal);
        }
        // Before 1970 is not a clock to trade on: the pass sees nothing settled.
        let now: u64 = u64::try_from(Utc::now().timestamp()).unwrap_or(0);
        tokio::select! {
            _ = cancel.cancelled() => break,
            _ = desk.tick(now) => {}
        }
        passes += 1;
        if passes.is_multiple_of(TICKS_PER_SUMMARY) {
            info!(active = desk.active(), stats = ?desk.stats(), "paper trading summary");
        }
    }
    info!(active = desk.active(), stats = ?desk.stats(), "paper trading stopped");
    desk.stats()
}

/// What happened since the start.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct PaperStats {
    pub signals: u64,
    /// Positions still open in the database at the start.
    pub resumed: u64,
    /// The entry never had a price: nothing is stored.
    pub never_bought: u64,
    pub closed: u64,
    /// Bought, but the exit never had a price.
    pub unevaluable: u64,
    /// Dropped on an error a retry would not change. A position already stored stays `open`, and is
    /// tried once more at the next start.
    pub failed: u64,
}

/// The signals being simulated.
#[derive(Debug)]
pub struct PaperDesk<S> {
    storage: S,
    config: ValidPaperConfig,
    active: Vec<Active>,
    is_resumed: bool,
    stats: PaperStats,
}

#[derive(Debug)]
struct Active {
    signal: PaperSignal,
    /// The open position is stored: nothing to write until it ends.
    is_stored: bool,
}

/// What to do with a signal after a pass.
enum Next {
    Keep,
    Drop,
}

impl<S: PaperStorage> PaperDesk<S> {
    pub fn new(storage: S, config: ValidPaperConfig) -> Self {
        Self {
            storage,
            config,
            active: Vec::new(),
            is_resumed: false,
            stats: PaperStats::default(),
        }
    }

    pub fn add(&mut self, signal: PaperSignal) {
        self.stats.signals += 1;
        self.active.push(Active {
            signal,
            is_stored: false,
        });
    }

    pub fn active(&self) -> usize {
        self.active.len()
    }

    pub fn stats(&self) -> PaperStats {
        self.stats
    }

    /// One pass at `now` (Unix seconds). A failing database ends the pass: the other signals would
    /// each wait for the same timeout. Everything is tried again at the next one.
    pub async fn tick(&mut self, now: u64) {
        if let Err(e) = self.resume().await {
            warn!(error = %e, "cannot read the open paper positions yet");
            return;
        }
        let mut k: usize = 0;
        while k < self.active.len() {
            match self.advance(k, now).await {
                Ok(Next::Keep) => k += 1,
                Ok(Next::Drop) => {
                    self.active.swap_remove(k);
                }
                Err(e @ PaperStoreError::Unavailable(_)) => {
                    warn!(error = %e, active = self.active.len(), "paper pass cut short");
                    // Last in the next pass: a signal that always fails must not starve the others.
                    let failing: Active = self.active.remove(k);
                    self.active.push(failing);
                    return;
                }
                Err(e) => {
                    let dropped: Active = self.active.swap_remove(k);
                    self.stats.failed += 1;
                    error!(error = %e, mint = %dropped.signal.mint, "paper signal dropped");
                }
            }
        }
    }

    /// Takes back, once, the positions a previous run left open.
    async fn resume(&mut self) -> Result<(), PaperStoreError> {
        if self.is_resumed {
            return Ok(());
        }
        for signal in self.storage.open_signals().await? {
            let is_known: bool = self
                .active
                .iter()
                .any(|active| active.signal.mint == signal.mint && active.signal.at == signal.at);
            if !is_known {
                self.stats.resumed += 1;
                self.active.push(Active {
                    signal,
                    is_stored: false,
                });
            }
        }
        self.is_resumed = true;
        Ok(())
    }

    async fn advance(&mut self, k: usize, now: u64) -> Result<Next, PaperStoreError> {
        let Active { signal, is_stored } = &self.active[k];
        let entry_at: u64 = signal.at.saturating_add(self.config.latency_secs);
        if now < entry_at.saturating_add(self.config.max_ingest_lag_secs) {
            return Ok(Next::Keep); // `simulate` would answer `Pending`
        }
        let from: u64 = entry_at.saturating_sub(self.config.max_curve_age_secs);
        let points: Vec<CurvePoint> = self.storage.points(&signal.mint, from, now).await?;
        let outcome: PaperOutcome = simulate(&points, signal.at, now, &self.config);
        if *is_stored && matches!(outcome, PaperOutcome::Open { .. }) {
            return Ok(Next::Keep);
        }
        let saved: SaveOutcome = self.storage.save(signal, &outcome).await?;
        debug!(mint = %signal.mint, signal_at = signal.at, now, ?outcome, "paper position");
        match saved {
            SaveOutcome::NotYet => Ok(Next::Keep),
            SaveOutcome::Open => {
                self.active[k].is_stored = true;
                Ok(Next::Keep)
            }
            SaveOutcome::NeverBought => {
                self.stats.never_bought += 1;
                Ok(Next::Drop)
            }
            SaveOutcome::Final => {
                match outcome {
                    PaperOutcome::Closed { .. } => self.stats.closed += 1,
                    _ => self.stats.unevaluable += 1,
                }
                Ok(Next::Drop)
            }
        }
    }
}

#[cfg(test)]
#[path = "paper_tests.rs"]
mod tests;
