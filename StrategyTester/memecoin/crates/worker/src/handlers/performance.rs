//! Keeps the results of the paper positions up to date in the database, where the API reads them.

use std::num::NonZeroU64;
use std::time::Duration;

use chrono::Utc;
use tokio::time::MissedTickBehavior;
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};

use crate::repositories::MongoPerformanceStore;

/// Time between two reports. Each one reads every stored position again.
pub const PERFORMANCE_EVERY: Duration = Duration::from_secs(5 * 60);

/// Refreshes the report at the start, then every [`PERFORMANCE_EVERY`], until `cancel`. A failure is
/// logged and the previous report stays: its `computedAt` tells its age.
pub async fn run_performance(
    store: MongoPerformanceStore,
    initial_capital_lamports: NonZeroU64,
    cancel: &CancellationToken,
) {
    let mut ticks = tokio::time::interval(PERFORMANCE_EVERY);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    loop {
        tokio::select! {
            _ = cancel.cancelled() => return,
            _ = ticks.tick() => {}
        }
        let refreshed = tokio::select! {
            _ = cancel.cancelled() => return,
            refreshed = store.refresh(initial_capital_lamports, Utc::now()) => refreshed,
        };
        match refreshed {
            Ok(report) => info!(
                closed = report.closed_positions,
                net_pnl_lamports = %report.net_pnl_lamports,
                unreadable = report.unreadable_positions,
                "paper results updated"
            ),
            Err(e) => warn!(error = %e, "paper results not updated"),
        }
    }
}
