//! Reads which X account every new token names, so that the API can tell who else names it.

use std::time::Duration;

use chrono::{DateTime, TimeDelta, Utc};
use memecoin_core::{Announced, Handle};
use mongodb::error::Error;
use tokio::time::{Interval, MissedTickBehavior};
use tokio_util::sync::CancellationToken;
use tracing::{debug, warn};

use crate::integrations::ipfs::AnnouncedAccounts;
use crate::repositories::{MongoXAccountStore, UnreadToken};

/// Time between two rounds.
pub const X_ACCOUNTS_EVERY: Duration = Duration::from_secs(60);

/// Pause between two readings. With [`MAX_READS`], under the 200 requests a minute the default gateway
/// allows, and above the ~20 tokens a minute Pump.fun creates.
pub const BETWEEN_READS: Duration = Duration::from_secs(1);

/// Most tokens read in one round, the latest ones: a backlog never delays the new tokens.
pub const MAX_READS: i64 = 40;

/// A token whose metadata cannot be read is tried again, round after round, until this age.
const MAX_AGE: TimeDelta = TimeDelta::hours(1);

/// Reads, every [`X_ACCOUNTS_EVERY`] until `cancel`, the accounts named by the tokens of the last hour.
pub async fn run_x_accounts<A: AnnouncedAccounts>(
    store: MongoXAccountStore,
    accounts: A,
    cancel: &CancellationToken,
) {
    let mut ticks: Interval = tokio::time::interval(X_ACCOUNTS_EVERY);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    loop {
        tokio::select! {
            _ = cancel.cancelled() => return,
            _ = ticks.tick() => {}
        }
        let read = tokio::select! {
            _ = cancel.cancelled() => return,
            read = read_x_accounts(&store, &accounts, Utc::now(), BETWEEN_READS) => read,
        };
        match read {
            Ok(tokens) => debug!(tokens, "X accounts of the tokens read"),
            Err(e) => warn!(error = %e, "X accounts of the tokens not stored"),
        }
    }
}

/// One round; returns how many tokens got an answer. A silence is never stored as "names nobody".
pub async fn read_x_accounts<A: AnnouncedAccounts>(
    store: &MongoXAccountStore,
    accounts: &A,
    now: DateTime<Utc>,
    pause: Duration,
) -> Result<usize, Error> {
    let tokens: Vec<UnreadToken> = store.unread_between(now - MAX_AGE, now, MAX_READS).await?;
    let mut answers: usize = 0;
    // no stop after some silences: the same unreadable tokens, sorted first, would hide the others
    for token in tokens {
        let answer: Option<Option<Handle>> = match accounts.announced(&token.metadata_cid).await {
            Announced::Account(handle) => Some(Some(handle)),
            Announced::Nobody => Some(None),
            Announced::Unavailable => None,
        };
        if let Some(account) = answer {
            store.save(&token.mint, account.as_ref()).await?;
            answers += 1;
        }
        tokio::time::sleep(pause).await;
    }
    Ok(answers)
}
