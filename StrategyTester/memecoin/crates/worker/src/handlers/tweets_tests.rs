use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use memecoin_core::Verdict;
use mongodb::bson::{self, oid::ObjectId};

use super::tweets::*;
use crate::integrations::ipfs::AnnouncedAccounts;
use crate::integrations::oembed::TweetLookup;
use crate::models::TweetRequestDoc;
use crate::repositories::{CheckedTweet, NextCheck, TokenIdentity, TweetStorage};
use chrono::{DateTime, Utc};
use memecoin_core::{Announced, Finding, Handle, Lookup, TweetRef};
use mongodb::error::Error;
use tokio_util::sync::CancellationToken;

const TWEET: &str = "1541815603606036480";
const TWEET_MS: i64 = 1_656_432_460_105;
const MINT: &str = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJospump";

#[derive(Clone, Default)]
struct FakeStore {
    due: Arc<Mutex<VecDeque<TweetRequestDoc>>>,
    token: Option<TokenIdentity>,
    saved: Arc<Mutex<Vec<CheckedTweet>>>,
}

impl TweetStorage for FakeStore {
    async fn take_due(&self, _: DateTime<Utc>) -> Result<Option<TweetRequestDoc>, Error> {
        Ok(self.due.lock().unwrap().pop_front())
    }
    async fn token(&self, _: &str) -> Result<Option<TokenIdentity>, Error> {
        Ok(self.token.clone())
    }
    async fn save(&self, _: &TweetRequestDoc, checked: &CheckedTweet) -> Result<(), Error> {
        self.saved.lock().unwrap().push(checked.clone());
        Ok(())
    }
    async fn request(&self, _: &TweetRef, _: &str, _: DateTime<Utc>) -> Result<(), Error> {
        unreachable!("the checks ask for nothing")
    }
}

struct FakeX(Lookup);

impl TweetLookup for FakeX {
    async fn lookup(&self, _: &TweetRef) -> Lookup {
        self.0.clone()
    }
}

/// Every token announces this account.
#[derive(Clone)]
struct FakeIpfs(Announced);

impl AnnouncedAccounts for FakeIpfs {
    async fn announced(&self, _: &str) -> Announced {
        self.0.clone()
    }
}

fn request(attempts: i64) -> TweetRequestDoc {
    TweetRequestDoc {
        id: ObjectId::new(),
        tweet_id: TWEET.into(),
        account: Some("jack".into()),
        mint: Some(MINT.into()),
        attempts,
        last_found_at: None,
        requested_at: date(Utc::now()),
    }
}

fn date(at: DateTime<Utc>) -> bson::DateTime {
    bson::DateTime::from_millis(at.timestamp_millis())
}

/// Seconds between the request and the next look at a tweet that exists.
fn recheck_age(checked: &CheckedTweet, request: &TweetRequestDoc) -> Option<i64> {
    match checked.next {
        NextCheck::Recheck(at) => {
            Some((at.timestamp_millis() - request.requested_at.timestamp_millis()) / 1_000)
        }
        _ => None,
    }
}

fn found(author: &str, text: &str) -> Lookup {
    Lookup::Found {
        author: Handle::new(author).unwrap(),
        text: text.into(),
    }
}

/// Runs the loop long enough (paused clock) to answer every request, then stops it.
async fn answers(store: FakeStore, requests: Vec<TweetRequestDoc>, x: Lookup) -> Vec<CheckedTweet> {
    answers_with(store, requests, x, Announced::Nobody).await
}

async fn answers_with(
    store: FakeStore,
    requests: Vec<TweetRequestDoc>,
    x: Lookup,
    announced: Announced,
) -> Vec<CheckedTweet> {
    store.due.lock().unwrap().extend(requests);
    let cancel = CancellationToken::new();
    let saved = store.saved.clone();
    let known = vec![Handle::new("elonmusk").unwrap()];
    tokio::join!(
        run_tweet_verifications(store, FakeX(x), FakeIpfs(announced), known, &cancel),
        async {
            tokio::time::sleep(TWEET_TICK * 10).await;
            cancel.cancel();
        }
    );
    let saved = saved.lock().unwrap();
    saved.clone()
}

fn store_with_token(metadata_cid: Option<&str>) -> FakeStore {
    FakeStore {
        token: Some(TokenIdentity {
            symbol: "PEPE".into(),
            created_at: bson::DateTime::from_millis(TWEET_MS + 60_000),
            metadata_cid: metadata_cid.map(str::to_owned),
        }),
        ..FakeStore::default()
    }
}

#[tokio::test(start_paused = true)]
async fn the_account_announced_by_the_token_is_read_but_not_trusted() {
    let jack = || Handle::new("jack").unwrap();
    let first_check = async |cid| {
        let announced = Announced::Account(jack());
        let requests = vec![request(1)];
        let store = store_with_token(cid);
        answers_with(store, requests, found("jack", MINT), announced)
            .await
            .remove(0)
    };
    let checked = first_check(Some("cid")).await;
    assert_eq!(checked.report.verdict, Verdict::Unverifiable);
    let announced_only = Finding::AuthorAnnouncedOnly { author: jack() };
    assert_eq!(checked.report.findings[0], announced_only);
    // no metadata stored: nobody is announced
    let checked = first_check(None).await;
    let unknown = Finding::AuthorUnknown { author: jack() };
    assert_eq!(checked.report.findings[0], unknown);
}

#[tokio::test(start_paused = true)]
async fn unread_metadata_is_asked_again_then_reported_as_unread() {
    let requests = vec![request(1), request(MAX_ATTEMPTS)];
    let store = store_with_token(Some("cid"));
    let checked = answers_with(store, requests, found("jack", MINT), Announced::Unavailable).await;
    assert!(matches!(checked[0].next, NextCheck::Retry(_)));
    assert!(matches!(checked[1].next, NextCheck::Recheck(_)));
    let unread = Finding::AnnouncedUnread {
        author: Handle::new("jack").unwrap(),
    };
    assert!(checked.iter().all(|c| c.report.findings[0] == unread));
}

#[tokio::test(start_paused = true)]
async fn a_found_tweet_is_compared_with_the_stored_token_and_done() {
    let store = store_with_token(None);
    let asked = TweetRequestDoc {
        account: Some("ElonMusk".into()),
        ..request(1)
    };
    let checked = answers(store, vec![asked], found("elonmusk", MINT)).await;
    assert_eq!(checked.len(), 1);
    assert_eq!(checked[0].report.verdict, Verdict::Authentic);
    assert_eq!(checked[0].report.findings.len(), 3);
    assert!(
        checked[0]
            .report
            .findings
            .contains(&Finding::PostedBeforeToken { secs: 60 })
    );
    assert_eq!(checked[0].author, Handle::new("elonmusk"));
    assert_eq!(checked[0].posted_at.unwrap().timestamp_millis(), TWEET_MS);
}

#[tokio::test(start_paused = true)]
async fn an_unknown_account_that_quotes_the_token_is_not_authentic() {
    let checked = answers(FakeStore::default(), vec![request(1)], found("jack", MINT)).await;
    assert_eq!(checked[0].report.verdict, Verdict::Unverifiable);
}

#[tokio::test(start_paused = true)]
async fn an_unknown_token_is_looked_for_by_its_address() {
    let checked = answers(FakeStore::default(), vec![request(1)], found("jack", MINT)).await;
    assert!(checked[0].report.findings.contains(&Finding::MentionsToken));
}

#[tokio::test(start_paused = true)]
async fn an_imitation_of_a_known_account_is_doubtful() {
    let checked = answers(
        FakeStore::default(),
        vec![request(1)],
        found("elonmusk_", ""),
    )
    .await;
    assert_eq!(checked[0].report.verdict, Verdict::Doubtful);
}

#[tokio::test(start_paused = true)]
async fn a_silent_x_is_asked_again_later_and_later_then_no_more() {
    let requests = (1..=MAX_ATTEMPTS).map(request).collect();
    let checked = answers(FakeStore::default(), requests, Lookup::Unavailable).await;
    let waits: Vec<Option<i64>> = checked
        .iter()
        .map(|c| match c.next {
            NextCheck::Retry(at) => Some((at - c.checked_at).num_seconds()),
            _ => None,
        })
        .collect();
    assert_eq!(waits, [Some(30), Some(60), Some(120), Some(240), None]);
    assert_eq!(checked[4].next, NextCheck::Never);
    assert!(
        checked
            .iter()
            .all(|c| c.report.verdict == Verdict::Unverifiable && c.author.is_none())
    );
    assert!(checked.iter().all(|c| c.replaces_former));
}

#[tokio::test(start_paused = true)]
async fn a_tweet_that_disappeared_is_reported_as_deleted_at_once() {
    let seen = TweetRequestDoc {
        last_found_at: Some(bson::DateTime::from_millis(TWEET_MS)),
        ..request(1)
    };
    let checked = answers(FakeStore::default(), vec![seen], Lookup::NotFound).await;
    assert_eq!(checked[0].report.findings, [Finding::DeletedSince]);
    assert_eq!(checked[0].next, NextCheck::Never);
    assert!(checked[0].replaces_former);
}

#[tokio::test(start_paused = true)]
async fn an_unreadable_request_is_closed_and_does_not_stop_the_next_ones() {
    let broken = TweetRequestDoc {
        tweet_id: "nope".into(),
        ..request(1)
    };
    let checked = answers(
        FakeStore::default(),
        vec![broken, request(1)],
        found("jack", ""),
    )
    .await;
    assert_eq!(checked.len(), 2);
    assert_eq!(checked[0].report.verdict, Verdict::Unverifiable);
    assert_eq!(
        (checked[0].posted_at, checked[0].next),
        (None, NextCheck::Never)
    );
}

#[tokio::test(start_paused = true)]
async fn a_tweet_that_exists_is_looked_at_again_one_hour_then_one_day_after_the_request() {
    let asked_ago = |secs: i64| TweetRequestDoc {
        requested_at: date(Utc::now() - chrono::Duration::seconds(secs)),
        ..request(1)
    };
    let requests = [asked_ago(0), asked_ago(3_601), asked_ago(24 * 3_600 + 1)];
    let checked = answers(FakeStore::default(), requests.to_vec(), found("jack", "")).await;
    let ages: Vec<Option<i64>> = checked
        .iter()
        .zip(&requests)
        .map(|(checked, request)| recheck_age(checked, request))
        .collect();
    assert_eq!(ages, [Some(3_600), Some(24 * 3_600), None]);
}

#[tokio::test(start_paused = true)]
async fn a_silent_x_does_not_replace_the_report_of_a_tweet_it_confirmed() {
    let known = |attempts| TweetRequestDoc {
        last_found_at: Some(bson::DateTime::from_millis(TWEET_MS)),
        ..request(attempts)
    };
    let requests = vec![known(1), known(MAX_ATTEMPTS)];
    let checked = answers(FakeStore::default(), requests, Lookup::Unavailable).await;
    assert!(checked.iter().all(|c| !c.replaces_former));
    assert!(matches!(checked[0].next, NextCheck::Retry(_)));
    // still worth a look later
    assert!(matches!(checked[1].next, NextCheck::Recheck(_)));
}

#[tokio::test(start_paused = true)]
async fn a_silent_gateway_does_not_replace_the_report_of_a_tweet_x_confirmed() {
    let known = TweetRequestDoc {
        last_found_at: Some(bson::DateTime::from_millis(TWEET_MS)),
        ..request(MAX_ATTEMPTS)
    };
    let store = || store_with_token(Some("cid"));
    let x = || found("jack", "");
    let checked = answers_with(store(), vec![known], x(), Announced::Unavailable).await;
    assert!(!checked[0].replaces_former);
    let first = answers_with(store(), vec![request(1)], x(), Announced::Unavailable).await;
    assert!(first[0].replaces_former);
}
