//! What the watched wallets bought (spec § 10.2).
//!
//! ```text
//!  Helius ──► POST /webhooks/helius (API) ──► `jobs` {pending}
//!                                                │ every WALLET_TICK: take the due ones
//!                                                ▼
//!             net changes of each watched wallet ──► classify (core) ──► `wallettrades`
//!                                                │
//!                                                └ event that cannot be read: {failed}, with the reason
//! ```

use std::time::Duration;

use chrono::{DateTime, Utc};
use memecoin_core::{WalletAction, classify};
use mongodb::bson;
use mongodb::error::Error;
use tokio::time::{Interval, MissedTickBehavior};
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};

use crate::models::{WalletEventDoc, WalletJobDoc, WalletTradeDoc};
use crate::repositories::{JobOutcome, WalletJobs};
use crate::utils::mongo::is_rejection_of_this_document;

/// Wait between two looks at the queue.
pub const WALLET_TICK: Duration = Duration::from_secs(2);

/// Runs until `cancel`. A failure of the database is logged; the job comes back after its lease.
pub async fn run_wallet_events(store: impl WalletJobs, cancel: &CancellationToken) {
    let mut ticks: Interval = tokio::time::interval(WALLET_TICK);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let work = async {
        loop {
            ticks.tick().await;
            if let Err(e) = read_all_due(&store).await {
                warn!(error = %e, "wallet events interrupted");
            }
        }
    };
    tokio::select! {
        _ = cancel.cancelled() => {}
        () = work => {}
    }
}

/// A job that fails does not stop the ones behind it: only an unreachable queue does. It is given up
/// when the database refuses its trade, and comes back for as long as the database is unwell.
async fn read_all_due(store: &impl WalletJobs) -> Result<(), Error> {
    while let Some(job) = store.take_due(Utc::now()).await? {
        let outcome = match read_event(store, &job).await {
            Ok(outcome) => outcome,
            Err(e) if is_rejection_of_this_document(&e) => JobOutcome::Failed(e.to_string()),
            Err(e) => {
                warn!(job = %job.id, attempt = job.attempts, error = %e, "wallet event left for later");
                continue;
            }
        };
        if let JobOutcome::Failed(why) = &outcome {
            warn!(job = %job.id, why, "wallet event given up");
        }
        store.close(&job, &outcome, Utc::now()).await?;
    }
    Ok(())
}

async fn read_event(store: &impl WalletJobs, job: &WalletJobDoc) -> Result<JobOutcome, Error> {
    let event: WalletEventDoc = match bson::from_document(job.payload.clone()) {
        Ok(event) => event,
        Err(e) => return Ok(JobOutcome::Failed(format!("unreadable event: {e}"))),
    };
    let Some(traded_at): Option<DateTime<Utc>> = event.traded_at() else {
        return Ok(JobOutcome::Failed("impossible date".to_owned()));
    };
    for wallet in store.watched(&event.addresses()).await? {
        let action: WalletAction = classify(&event.changes_of(&wallet));
        let trade: Option<WalletTradeDoc> =
            WalletTradeDoc::new(&event, &wallet, action, traded_at, Utc::now());
        if let Some(trade) = trade {
            store.record(&trade).await?;
            info!(signature = %trade.signature, kind = %trade.kind, "watched wallet: trade recorded");
        }
    }
    Ok(JobOutcome::Done)
}
