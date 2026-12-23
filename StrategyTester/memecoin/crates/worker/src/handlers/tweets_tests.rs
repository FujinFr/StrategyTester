use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use memecoin_core::Verdict;
use mongodb::bson::{self, oid::ObjectId};

use super::tweets::*;
use crate::integrations::oembed::TweetLookup;
use crate::models::TweetRequestDoc;
use crate::repositories::{CheckedTweet, TokenIdentity, TweetStorage};
use chrono::{DateTime, Utc};
use memecoin_core::{Finding, Handle, Lookup, TweetRef};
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
}

struct FakeX(Lookup);

impl TweetLookup for FakeX {
    async fn lookup(&self, _: &TweetRef) -> Lookup {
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
    store.due.lock().unwrap().extend(requests);
    let cancel = CancellationToken::new();
    let saved = store.saved.clone();
    let known = vec![Handle::new("elonmusk").unwrap()];
    tokio::join!(
        run_tweet_verifications(store, FakeX(x), known, &cancel),
        async {
            tokio::time::sleep(TWEET_TICK * 10).await;
            cancel.cancel();
        }
    );
    let saved = saved.lock().unwrap();
    saved.clone()
}

#[tokio::test(start_paused = true)]
async fn a_found_tweet_is_compared_with_the_stored_token_and_done() {
    let store = FakeStore {
        token: Some(TokenIdentity {
            symbol: "PEPE".into(),
            created_at: bson::DateTime::from_millis(TWEET_MS + 60_000),
        }),
        ..FakeStore::default()
    };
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
    assert_eq!(checked[0].retry_at, None);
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
        .map(|c| c.retry_at.map(|at| (at - c.checked_at).num_seconds()))
        .collect();
    assert_eq!(waits, [Some(30), Some(60), Some(120), Some(240), None]);
    assert!(
        checked
            .iter()
            .all(|c| c.report.verdict == Verdict::Unverifiable && c.author.is_none())
    );
}

#[tokio::test(start_paused = true)]
async fn a_tweet_that_disappeared_is_reported_as_deleted_at_once() {
    let seen = TweetRequestDoc {
        last_found_at: Some(bson::DateTime::from_millis(TWEET_MS)),
        ..request(1)
    };
    let checked = answers(FakeStore::default(), vec![seen], Lookup::NotFound).await;
    assert_eq!(checked[0].report.findings, [Finding::DeletedSince]);
    assert_eq!(checked[0].retry_at, None);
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
    assert_eq!((checked[0].posted_at, checked[0].retry_at), (None, None));
}
