use std::collections::{BTreeSet, VecDeque};
use std::sync::{Arc, Mutex};

use chrono::{DateTime, Utc};
use mongodb::bson::{self, Bson, Document, doc, oid::ObjectId};
use mongodb::error::{Error, ErrorKind, WriteFailure};
use tokio_util::sync::CancellationToken;

use super::wallets::*;
use crate::models::{WalletJobDoc, WalletTradeDoc};
use crate::repositories::{JobOutcome, WalletJobs};

const WALLET: &str = "Wallet";
const MEME: &str = "Meme";

#[derive(Clone, Default)]
struct FakeQueue {
    due: Arc<Mutex<VecDeque<WalletJobDoc>>>,
    trades: Arc<Mutex<Vec<WalletTradeDoc>>>,
    closed: Arc<Mutex<Vec<(ObjectId, JobOutcome)>>>,
    /// The database answers this error code to the trade of the transaction `bad`.
    error_code: Option<i32>,
}

impl WalletJobs for FakeQueue {
    async fn take_due(&self, _: DateTime<Utc>) -> Result<Option<WalletJobDoc>, Error> {
        Ok(self.due.lock().unwrap().pop_front())
    }
    async fn watched(&self, addresses: &BTreeSet<&str>) -> Result<Vec<String>, Error> {
        let watched = [WALLET, "Second"].into_iter();
        Ok(watched
            .filter(|wallet| addresses.contains(wallet))
            .map(str::to_owned)
            .collect())
    }
    async fn record(&self, trade: &WalletTradeDoc) -> Result<(), Error> {
        if let Some(code) = self.error_code.filter(|_| trade.signature == "bad") {
            let failure = bson::from_document(doc! { "code": code, "errmsg": "test" }).unwrap();
            return Err(ErrorKind::Write(WriteFailure::WriteError(failure)).into());
        }
        self.trades.lock().unwrap().push(trade.clone());
        Ok(())
    }
    async fn close(
        &self,
        job: &WalletJobDoc,
        outcome: &JobOutcome,
        _: DateTime<Utc>,
    ) -> Result<(), Error> {
        let mut closed = self.closed.lock().unwrap();
        closed.push((job.id, outcome.clone()));
        Ok(())
    }
}

fn job(attempts: i64, payload: Document) -> WalletJobDoc {
    WalletJobDoc {
        id: ObjectId::new(),
        payload,
        attempts,
    }
}

fn account(address: &str, owner: &str, lamports: i64, tokens: &str) -> Document {
    let change = doc! { "userAccount": owner, "tokenAccount": address, "mint": MEME, "rawTokenAmount": { "decimals": 6, "tokenAmount": tokens } };
    doc! { "account": address, "nativeBalanceChange": lamports, "tokenBalanceChanges": [change] }
}

/// `payer` gives 0.1 SOL; each of `buyers` receives 42 tokens.
fn payload(signature: &str, payer: &str, buyers: &[&str]) -> Document {
    let mut accounts = vec![
        doc! { "account": payer, "nativeBalanceChange": -100_005_000_i64, "tokenBalanceChanges": [] },
    ];
    accounts.extend(
        buyers
            .iter()
            .map(|buyer| account(&format!("{buyer}-ata"), buyer, 0, "42")),
    );
    doc! { "signature": signature, "feePayer": payer, "timestamp": 1_800_000_000_i64, "fee": 5_000, "accountData": accounts }
}

async fn run(queue: &FakeQueue, jobs: Vec<WalletJobDoc>) {
    queue.due.lock().unwrap().extend(jobs);
    let cancel = CancellationToken::new();
    tokio::join!(run_wallet_events(queue.clone(), &cancel), async {
        tokio::time::sleep(WALLET_TICK * 3).await;
        cancel.cancel();
    });
}

#[tokio::test(start_paused = true)]
async fn a_purchase_of_a_watched_wallet_is_recorded_and_its_job_closed() {
    let queue = FakeQueue::default();
    run(&queue, vec![job(1, payload("sig", WALLET, &[WALLET]))]).await;
    let trades = queue.trades.lock().unwrap();
    let [trade] = trades.as_slice() else {
        panic!("{trades:?}");
    };
    assert_eq!(
        (trade.wallet.as_str(), trade.kind.as_str()),
        (WALLET, "buy")
    );
    assert_eq!(trade.mint.as_deref(), Some(MEME));
    assert_eq!(trade.token_amount.unwrap().to_string(), "42");
    assert_eq!(trade.token_decimals, Some(6));
    assert_eq!(trade.paid_lamports.unwrap().to_string(), "100000000");
    assert_eq!(trade.traded_at.timestamp_millis(), 1_800_000_000_000);
    assert_eq!(queue.closed.lock().unwrap()[0].1, JobOutcome::Done);
}

#[tokio::test(start_paused = true)]
async fn one_transaction_can_concern_several_watched_wallets() {
    let queue = FakeQueue::default();
    let shared = payload("sig", WALLET, &["Second", WALLET]);
    run(&queue, vec![job(1, shared)]).await;
    let trades = queue.trades.lock().unwrap();
    // Second received tokens for nothing: a gift, not a purchase
    assert_eq!(trades.len(), 1);
    assert_eq!(trades[0].wallet, WALLET);
}

#[tokio::test(start_paused = true)]
async fn an_event_of_nobody_watched_is_closed_without_a_trade() {
    let queue = FakeQueue::default();
    run(
        &queue,
        vec![job(1, payload("sig", "Stranger", &["Stranger"]))],
    )
    .await;
    assert!(queue.trades.lock().unwrap().is_empty());
    assert_eq!(queue.closed.lock().unwrap()[0].1, JobOutcome::Done);
}

#[tokio::test(start_paused = true)]
async fn an_unreadable_event_is_given_up_with_the_reason() {
    let queue = FakeQueue::default();
    let mut without_changes = payload("sig", WALLET, &[WALLET]);
    without_changes.insert("accountData", Bson::Null);
    let mut impossible_date = payload("sig", WALLET, &[WALLET]);
    impossible_date.insert("timestamp", i64::MAX);
    run(
        &queue,
        vec![job(1, without_changes), job(1, impossible_date)],
    )
    .await;
    let closed = queue.closed.lock().unwrap();
    assert_eq!(closed.len(), 2);
    for (_, outcome) in closed.iter() {
        assert!(
            matches!(outcome, JobOutcome::Failed(why) if !why.is_empty()),
            "{outcome:?}"
        );
    }
}

/// How the job of the transaction `bad` ends; the one behind it is always read.
async fn end_of_bad_job(error_code: i32) -> Option<JobOutcome> {
    let queue = FakeQueue {
        error_code: Some(error_code),
        ..FakeQueue::default()
    };
    let read = |signature| job(9, payload(signature, WALLET, &[WALLET]));
    let jobs = vec![read("bad"), read("good")];
    let (bad, good) = (jobs[0].id, jobs[1].id);
    run(&queue, jobs).await;
    let closed = queue.closed.lock().unwrap();
    assert!(closed.contains(&(good, JobOutcome::Done)));
    let end = closed.iter().find(|(id, _)| *id == bad);
    end.map(|(_, outcome)| outcome.clone())
}

#[tokio::test(start_paused = true)]
async fn a_job_is_given_up_when_its_trade_is_refused_not_when_the_database_is_unwell() {
    // 121 DocumentValidationFailure, 189 PrimarySteppedDown
    assert!(matches!(
        end_of_bad_job(121).await,
        Some(JobOutcome::Failed(_))
    ));
    assert_eq!(end_of_bad_job(189).await, None);
}
