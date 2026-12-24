//! Answers the tweet verifications asked through the API (spec § 10).
//!
//! ```text
//!  POST /tweets/verify ──► `tweetverifications` {pending}
//!                               │ every TWEET_TICK: take the due ones, one at a time
//!                               ▼
//!            lookup (integrations/oembed) ──► account announced by the token (integrations/ipfs)
//!                               │                 ──► verify (core) ──► save the report {done}
//!                               ├ X or IPFS did not answer: verdict `unverifiable`, tried again later
//!                               └ tweet found: looked at again 1 h, then 24 h after the request (deleted since?)
//! ```

use std::time::Duration;

use chrono::{DateTime, Utc};
use memecoin_core::{
    Announced, Finding, Handle, Lookup, TokenClaim, TweetClaim, TweetRef, TweetReport, Verdict,
    parse_tweet_id, verify,
};
use mongodb::error::Error;
use tokio::time::MissedTickBehavior;
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};

use crate::integrations::ipfs::AnnouncedAccounts;
use crate::integrations::oembed::TweetLookup;
use crate::models::TweetRequestDoc;
use crate::repositories::{CheckedTweet, NextCheck, TokenIdentity, TweetStorage};

/// Wait between two looks at the queue.
pub const TWEET_TICK: Duration = Duration::from_secs(2);
/// Wait between two questions to X: its limits are not published (spec § 4: moderate use).
pub const BETWEEN_LOOKUPS: Duration = Duration::from_secs(1);
/// Tries of a request before `unverifiable` is final.
pub const MAX_ATTEMPTS: i64 = 5;
const FIRST_RETRY: Duration = Duration::from_secs(30);
/// Ages of a request at which a tweet that exists is looked at again (spec § 10.5).
const RECHECK_AGES: [Duration; 2] = [Duration::from_secs(3_600), Duration::from_secs(24 * 3_600)];

/// Runs until `cancel`. A failure of the database is logged; the request comes back after its lease.
pub async fn run_tweet_verifications(
    store: impl TweetStorage,
    lookup: impl TweetLookup,
    accounts: impl AnnouncedAccounts,
    known_accounts: Vec<Handle>,
    cancel: &CancellationToken,
) {
    let checker = TweetChecker {
        store,
        lookup,
        accounts,
        known_accounts,
    };
    let mut ticks = tokio::time::interval(TWEET_TICK);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let work = async {
        loop {
            ticks.tick().await;
            if let Err(e) = checker.answer_all_due().await {
                warn!(error = %e, "tweet verifications interrupted");
            }
        }
    };
    tokio::select! {
        _ = cancel.cancelled() => {}
        () = work => {}
    }
}

struct TweetChecker<S, L, A> {
    store: S,
    lookup: L,
    accounts: A,
    known_accounts: Vec<Handle>,
}

impl<S: TweetStorage, L: TweetLookup, A: AnnouncedAccounts> TweetChecker<S, L, A> {
    async fn answer_all_due(&self) -> Result<(), Error> {
        while let Some(request) = self.store.take_due(Utc::now()).await? {
            self.answer(&request).await?;
            tokio::time::sleep(BETWEEN_LOOKUPS).await;
        }
        Ok(())
    }

    async fn answer(&self, request: &TweetRequestDoc) -> Result<(), Error> {
        let Some(tweet) = tweet_of(request) else {
            // The API checks the id: a document written by something else. Closed, or it would come back at every lease.
            warn!(id = %request.id, "unreadable tweet id, closed as unverifiable");
            return self.store.save(request, &unreadable(Utc::now())).await;
        };
        // before the lookup: X is not asked for nothing when the database fails
        let token: Option<TokenIdentity> = match &request.mint {
            Some(mint) => self.store.token(mint).await?,
            None => None,
        };
        let answer: Lookup = self.lookup.lookup(&tweet).await;
        let announced: Announced = self.announced(&answer, token.as_ref()).await;
        let report: TweetReport = verify(
            &answer,
            &TweetClaim {
                tweet: &tweet,
                announced: &announced,
                known_accounts: &self.known_accounts,
                token: request
                    .mint
                    .as_deref()
                    .map(|mint| token_claim(mint, token.as_ref())),
                was_found_before: request.last_found_at.is_some(),
            },
        );
        info!(tweet = tweet.id, verdict = ?report.verdict, attempt = request.attempts, "tweet checked");
        let now: DateTime<Utc> = Utc::now();
        let checked = CheckedTweet {
            posted_at: posted_at(&tweet),
            checked_at: now,
            next: next_check(&answer, &report, request, now),
            replaces_former: !says_nothing_new(&report, request),
            report,
            author: author_of(answer),
        };
        self.store.save(request, &checked).await
    }

    /// Asked only for a tweet that exists: without an author there is nothing to compare.
    async fn announced(&self, answer: &Lookup, token: Option<&TokenIdentity>) -> Announced {
        let cid: Option<&String> = token.and_then(|token| token.metadata_cid.as_ref());
        match (answer, cid) {
            (Lookup::Found { .. }, Some(cid)) => self.accounts.announced(cid).await,
            _ => Announced::Nobody,
        }
    }
}

fn unreadable(now: DateTime<Utc>) -> CheckedTweet {
    CheckedTweet {
        report: TweetReport {
            verdict: Verdict::Unverifiable,
            findings: vec![Finding::LookupFailed],
        },
        author: None,
        posted_at: None,
        checked_at: now,
        replaces_former: true,
        next: NextCheck::Never,
    }
}

fn tweet_of(request: &TweetRequestDoc) -> Option<TweetRef> {
    Some(TweetRef {
        id: parse_tweet_id(&request.tweet_id).ok()?,
        handle: request.account.as_deref().and_then(Handle::new),
    })
}

/// A token that is not stored yet is still looked for by its address.
fn token_claim<'a>(mint: &'a str, token: Option<&'a TokenIdentity>) -> TokenClaim<'a> {
    TokenClaim {
        mint,
        ticker: token.map_or("", |token| &token.symbol),
        created_at_ms: token.and_then(|token| token.created_at.timestamp_millis().try_into().ok()),
    }
}

fn posted_at(tweet: &TweetRef) -> Option<DateTime<Utc>> {
    DateTime::from_timestamp_millis(tweet.posted_at_ms()?.try_into().ok()?)
}

fn next_check(
    answer: &Lookup,
    report: &TweetReport,
    request: &TweetRequestDoc,
    now: DateTime<Utc>,
) -> NextCheck {
    if let Some(wait) = retry_wait(report, request.attempts) {
        return NextCheck::Retry(now + wait);
    }
    let may_exist =
        matches!(answer, Lookup::Found { .. }) || is_silent_about_known(answer, request);
    if !may_exist {
        return NextCheck::Never;
    }
    let requested_at: Option<DateTime<Utc>> =
        DateTime::from_timestamp_millis(request.requested_at.timestamp_millis());
    requested_at
        .and_then(|asked| {
            RECHECK_AGES
                .iter()
                .map(|age| asked + *age)
                .find(|at| *at > now)
        })
        .map_or(NextCheck::Never, NextCheck::Recheck)
}

/// Nothing could be concluded about a tweet confirmed before because someone (X, or the gateway of the token)
/// gave no answer: the former report stays.
fn says_nothing_new(report: &TweetReport, request: &TweetRequestDoc) -> bool {
    request.last_found_at.is_some()
        && report.verdict == Verdict::Unverifiable
        && report.findings.iter().any(Finding::is_temporary)
}

/// X gives no answer about a tweet it confirmed before: that says nothing new.
fn is_silent_about_known(answer: &Lookup, request: &TweetRequestDoc) -> bool {
    matches!(answer, Lookup::Unavailable) && request.last_found_at.is_some()
}

/// 30 s, 1 min, 2 min, 4 min, then nothing. Only when someone gave no answer: a tweet not found is an answer.
fn retry_wait(report: &TweetReport, attempts: i64) -> Option<Duration> {
    let is_last = attempts >= MAX_ATTEMPTS;
    if is_last || !report.findings.iter().any(Finding::is_temporary) {
        return None;
    }
    let doublings: u32 = u32::try_from(attempts - 1).unwrap_or(0);
    Some(FIRST_RETRY * 2_u32.pow(doublings))
}

fn author_of(answer: Lookup) -> Option<Handle> {
    match answer {
        Lookup::Found { author, .. } => Some(author),
        Lookup::NotFound | Lookup::Unavailable => None,
    }
}
