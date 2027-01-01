//! What the watched wallets bought (spec § 10.2).
//!
//! ```text
//!  Helius ──► POST /webhooks/helius (API) ──► `jobs` {pending}
//!                                                │ every WALLET_TICK: take the due ones
//!                                                ▼
//!             net changes of each watched wallet ──► classify (core) ──► `wallettrades`
//!                                                │
//!                                                │      a purchase: the tweet its token links to
//!                                                │      (IPFS metadata) ──► `tweetverifications` {pending}
//!                                                │      and a message to the operator (`alerts`)
//!                                                └ event that cannot be read: {failed}, with the reason
//! ```

use std::collections::BTreeSet;
use std::time::Duration;

use chrono::{DateTime, Utc};
use memecoin_core::{WalletAction, classify};
use mongodb::bson;
use mongodb::error::Error;
use tokio::time::{Interval, MissedTickBehavior};
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};

use super::alerts::AlertSender;
use crate::integrations::ipfs::{LinkedTweet, LinkedTweets};
use crate::models::{WalletEventDoc, WalletJobDoc, WalletTradeDoc};
use crate::repositories::{JobOutcome, TokenIdentity, TweetStorage, WalletJobs};
use crate::services::Alert;
use crate::utils::mongo::is_rejection_of_this_document;

/// Wait between two looks at the queue.
pub const WALLET_TICK: Duration = Duration::from_secs(2);
/// Tries of a job whose token metadata cannot be read, one per lease: an hour, so that an outage of the
/// gateway loses nothing.
pub const MAX_JOB_ATTEMPTS: i64 = 60;

/// Runs until `cancel`. A failure of the database is logged; the job comes back after its lease.
pub async fn run_wallet_events(
    store: impl WalletJobs,
    linked: Option<LinkedTweetRequests<impl TweetStorage, impl LinkedTweets>>,
    alerts: Option<AlertSender>,
    cancel: &CancellationToken,
) {
    let reader = EventReader {
        store,
        linked,
        alerts,
    };
    let mut ticks: Interval = tokio::time::interval(WALLET_TICK);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let work = async {
        loop {
            ticks.tick().await;
            if let Err(e) = reader.read_all_due().await {
                warn!(error = %e, "wallet events interrupted");
            }
        }
    };
    tokio::select! {
        _ = cancel.cancelled() => {}
        () = work => {}
    }
}

/// Asks for the check of the tweets linked by the tokens that were bought.
pub struct LinkedTweetRequests<T, L> {
    pub tweets: T,
    pub links: L,
}

struct EventReader<S, T, L> {
    store: S,
    /// `None` while the tweet verification is off: nobody would answer.
    linked: Option<LinkedTweetRequests<T, L>>,
    /// `None`: nobody to tell.
    alerts: Option<AlertSender>,
}

impl<S: WalletJobs, T: TweetStorage, L: LinkedTweets> EventReader<S, T, L> {
    /// A job that fails does not stop the ones behind it: only an unreachable queue does. It is given up
    /// when the database refuses its trade, and comes back for as long as the database is unwell.
    async fn read_all_due(&self) -> Result<(), Error> {
        while let Some(job) = self.store.take_due(Utc::now()).await? {
            let outcome = match self.read_event(&job).await {
                Ok(Reading::Ended(outcome)) => outcome,
                Ok(Reading::MetadataUnread) if job.attempts >= MAX_JOB_ATTEMPTS => {
                    JobOutcome::Failed("the metadata of the token was not read".to_owned())
                }
                Ok(Reading::MetadataUnread) => continue, // logged by the client; back after its lease
                Err(e) if is_rejection_of_this_document(&e) => JobOutcome::Failed(e.to_string()),
                Err(e) => {
                    warn!(job = %job.id, attempt = job.attempts, error = %e, "wallet event left for later");
                    continue;
                }
            };
            if let JobOutcome::Failed(why) = &outcome {
                warn!(job = %job.id, why, "wallet event given up");
            }
            self.store.close(&job, &outcome, Utc::now()).await?;
        }
        Ok(())
    }

    async fn read_event(&self, job: &WalletJobDoc) -> Result<Reading, Error> {
        let event: WalletEventDoc = match bson::from_document(job.payload.clone()) {
            Ok(event) => event,
            Err(e) => return Ok(Reading::failed(format!("unreadable event: {e}"))),
        };
        let Some(traded_at): Option<DateTime<Utc>> = event.traded_at() else {
            return Ok(Reading::failed("impossible date".to_owned()));
        };
        let mut bought: BTreeSet<String> = BTreeSet::new();
        for wallet in self.store.watched(&event.addresses()).await? {
            let action: WalletAction = classify(&event.changes_of(&wallet));
            let mut purchase: Option<Alert> = None;
            if let WalletAction::Buy { mint, paid, .. } = &action {
                bought.insert(mint.clone());
                purchase = Some(Alert::wallet_bought(
                    &wallet,
                    mint,
                    paid,
                    &event.signature,
                    u64::try_from(traded_at.timestamp()).unwrap_or_default(),
                ));
            }
            let trade: Option<WalletTradeDoc> =
                WalletTradeDoc::new(&event, &wallet, action, traded_at, Utc::now());
            if let Some(trade) = trade {
                // a job read again tells nothing twice
                let is_new: bool = self.store.record(&trade).await?;
                if is_new && let (Some(alerts), Some(purchase)) = (&self.alerts, purchase) {
                    alerts.send(purchase);
                }
                info!(signature = %trade.signature, kind = %trade.kind, "watched wallet: trade recorded");
            }
        }
        // after every trade: a silent gateway delays none of them
        if let Some(linked) = &self.linked {
            let mut all_read = true;
            for mint in &bought {
                all_read &= linked.request_for(mint).await?;
            }
            if !all_read {
                return Ok(Reading::MetadataUnread);
            }
        }
        Ok(Reading::Ended(JobOutcome::Done))
    }
}

/// How the reading of a job went. Every step can be repeated, so a job is tried again as a whole.
enum Reading {
    Ended(JobOutcome),
    /// The trades are stored; the gateway was silent about the tweet of the token.
    MetadataUnread,
}

impl Reading {
    fn failed(why: String) -> Self {
        Self::Ended(JobOutcome::Failed(why))
    }
}

impl<T: TweetStorage, L: LinkedTweets> LinkedTweetRequests<T, L> {
    /// `false` when the metadata of the token could not be read.
    async fn request_for(&self, mint: &str) -> Result<bool, Error> {
        let token: Option<TokenIdentity> = self.tweets.token(mint).await?;
        let Some(cid) = token.and_then(|token| token.metadata_cid) else {
            return Ok(true); // a token never seen by the ingestion, or without readable metadata
        };
        match self.links.linked_tweet(&cid).await {
            LinkedTweet::Tweet(tweet) => {
                self.tweets.request(&tweet, mint, Utc::now()).await?;
                Ok(true)
            }
            LinkedTweet::None => Ok(true),
            LinkedTweet::Unavailable => Ok(false),
        }
    }
}
