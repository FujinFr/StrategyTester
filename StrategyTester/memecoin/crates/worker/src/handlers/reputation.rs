//! Keeps the reputation of the creators up to date in the database, where the API reads it.

use std::time::Duration;

use chrono::{DateTime, TimeDelta, Utc};
use memecoin_core::{ReputationPart, reputation};
use mongodb::error::Error;
use tokio::time::{Interval, MissedTickBehavior};
use tokio_util::sync::CancellationToken;
use tracing::{debug, warn};

use crate::models::CreatorReputationDoc;
use crate::repositories::{CreatorPast, MongoReputationStore};
use crate::utils::mongo::is_rejection_of_this_document;

/// Time between two rounds.
pub const REPUTATION_EVERY: Duration = Duration::from_secs(60);

/// How far the first round looks back. Older creators are computed when their next token is judged.
const FIRST_LOOK_BACK: TimeDelta = TimeDelta::hours(24);

/// Two rounds overlap by this much: a verdict is stored after the instant it carries,
/// minutes later when the database was down.
const OVERLAP: TimeDelta = TimeDelta::minutes(10);

/// Computes, every [`REPUTATION_EVERY`] until `cancel`, the creators whose tokens were judged since the
/// last round that succeeded. A failure is logged and its creators are taken again by the next round.
pub async fn run_reputations(store: MongoReputationStore, cancel: &CancellationToken) {
    let mut ticks: Interval = tokio::time::interval(REPUTATION_EVERY);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut since: DateTime<Utc> = Utc::now() - FIRST_LOOK_BACK;
    loop {
        tokio::select! {
            _ = cancel.cancelled() => return,
            _ = ticks.tick() => {}
        }
        let now: DateTime<Utc> = Utc::now();
        let refreshed = tokio::select! {
            _ = cancel.cancelled() => return,
            refreshed = refresh_reputations(&store, since, now) => refreshed,
        };
        since = next_since(since, now, refreshed.is_ok());
        match refreshed {
            Ok(creators) => debug!(creators, "creators' reputations updated"),
            Err(e) => warn!(error = %e, "creators' reputations not updated"),
        }
    }
}

/// Where the next round starts: a round that failed is taken again whole.
fn next_since(since: DateTime<Utc>, round: DateTime<Utc>, succeeded: bool) -> DateTime<Utc> {
    if succeeded { round - OVERLAP } else { since }
}

/// Replaces the reputation of every creator with a token judged after `since`; returns how many.
pub async fn refresh_reputations(
    store: &MongoReputationStore,
    since: DateTime<Utc>,
    now: DateTime<Utc>,
) -> Result<usize, Error> {
    let creators: Vec<CreatorPast> = store.judged_between(since, now).await?;
    let mut count: usize = 0;
    for past in creators {
        let parts: Vec<ReputationPart> = reputation(&past.tokens);
        let document = CreatorReputationDoc::new(past.creator, &parts, now);
        match store.save(&document).await {
            Ok(()) => count += 1,
            // it would be refused again: it must not stop the creators after it, round after round
            Err(e) if is_rejection_of_this_document(&e) => {
                warn!(creator = %document.creator, error = %e, "reputation refused: skipped");
            }
            Err(e) => return Err(e),
        }
    }
    Ok(count)
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;

    use super::*;

    #[test]
    fn a_failed_round_is_taken_again_and_a_good_one_overlaps_the_next() {
        let round = Utc.timestamp_opt(1_800_000_000, 0).unwrap();
        let since = round - FIRST_LOOK_BACK;
        assert_eq!(next_since(since, round, false), since);
        assert_eq!(next_since(since, round, true), round - OVERLAP);
    }
}
