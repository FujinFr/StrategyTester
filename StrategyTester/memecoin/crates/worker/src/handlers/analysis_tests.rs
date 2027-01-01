use std::collections::VecDeque;

use memecoin_core::curve::{INITIAL_VIRTUAL_TOKEN_RESERVES, TOKEN_TOTAL_SUPPLY};
use memecoin_core::{Authorities, CurveState, Measured, Side, Status, Trade, ValidPaperConfig};
use mongodb::error::Error;
use tokio::task::JoinHandle;

use super::super::alerts::alert_channel;
use super::super::analysis_sink::analysis_channel;
use super::super::curve_feed::{FollowRequest, start_channel};
use super::super::filtered_buys::FILTERED_REASON;
use super::super::signal_sink::signal_channel;
use super::*;
use crate::integrations::pumpfun::TradeEvent;
use crate::integrations::solana_rpc::{MintAccount, Position};
use crate::models::PaperStrategy;

const MINT: &str = "MINT";

/// Gives its pages in order, then empty ones; notes what it was asked.
#[derive(Clone, Default)]
struct FakeChain {
    pages: Arc<Mutex<VecDeque<Page>>>,
    asked: Arc<Mutex<Vec<String>>>,
    is_down: bool,
}

impl FakeChain {
    fn asked(&self) -> Vec<String> {
        self.asked.lock().unwrap().clone()
    }

    fn answer<T>(&self, question: String, value: T) -> Result<T, RpcFailure> {
        self.asked.lock().unwrap().push(question);
        if self.is_down {
            return Err(RpcFailure::Status(429));
        }
        Ok(value)
    }
}

impl ChainReader for FakeChain {
    async fn page(
        &self,
        curve: &str,
        from_slot: Option<u64>,
        next: Option<&str>,
    ) -> Result<Page, RpcFailure> {
        let page = self.pages.lock().unwrap().pop_front().unwrap_or_default();
        self.answer(format!("{curve} {from_slot:?} {next:?}"), page)
    }

    async fn mint(&self, mint: &str) -> Result<MintAccount, RpcFailure> {
        let account = MintAccount {
            supply: TOKEN_TOTAL_SUPPLY,
            authorities: Authorities {
                mint_active: false,
                freeze_active: false,
            },
        };
        self.answer(mint.to_owned(), account)
    }
}

#[derive(Clone, Default)]
struct FakeStore {
    verdicts: Arc<Mutex<Vec<Assessment>>>,
    followed: Arc<Mutex<Vec<PriceStart>>>,
}

impl AssessmentStorage for FakeStore {
    async fn save(&self, assessment: &Assessment) -> Result<(), Error> {
        self.verdicts.lock().unwrap().push(assessment.clone());
        Ok(())
    }

    async fn follow_price(&self, start: &PriceStart) -> Result<(), Error> {
        self.followed.lock().unwrap().push(start.clone());
        Ok(())
    }
}

/// 25 wallets, each buying 0.5 % of the supply, one per page of the chain when `pages` says so.
fn trades(created_at: u64) -> Vec<(Position, Vec<TradeEvent>)> {
    let tokens: u64 = TOKEN_TOTAL_SUPPLY / 200;
    (0..25_u8)
        .map(|n| {
            let slot = u64::from(n) * 10;
            let trade = Trade {
                slot,
                at: created_at + u64::from(n),
                wallet: [n + 2; 32],
                side: Side::Buy,
                sol_lamports: 400_000_000,
                tokens,
                token_reserves_after: INITIAL_VIRTUAL_TOKEN_RESERVES - u64::from(n + 1) * tokens,
            };
            let mint = MINT.to_owned();
            (
                Position { slot, index: 0 },
                vec![TradeEvent { mint, trade }],
            )
        })
        .collect()
}

fn page(transactions: &[(Position, Vec<TradeEvent>)], next: Option<&str>) -> Page {
    Page {
        transactions: transactions.to_vec(),
        unreadable: 0,
        next: next.map(str::to_owned),
    }
}

/// The curve after [`trades`], holding `sol` SOL.
fn curve(sol: u64, observed_at: u64) -> AnalysisEvent {
    AnalysisEvent::Curve {
        mint: MINT.to_owned(),
        state: Measured {
            value: CurveState {
                virtual_sol_reserves: (30 + sol) * 1_000_000_000,
                virtual_token_reserves: INITIAL_VIRTUAL_TOKEN_RESERVES - TOKEN_TOTAL_SUPPLY / 8,
                real_sol_reserves: sol * 1_000_000_000,
                real_token_reserves: 668_100_000_000_000,
                complete: false,
            },
            observed_at,
        },
    }
}

async fn first_verdict(chain: FakeChain, sol: u64, monthly_credits: u64) -> Assessment {
    verdicts(chain, sol, monthly_credits, Some(false), None, 1)
        .await
        .remove(0)
}

/// Launches a token 100 s old, sends its curve, and returns its first `count` verdicts.
async fn verdicts(
    chain: FakeChain,
    sol: u64,
    monthly_credits: u64,
    is_mayhem: Option<bool>,
    buys: Option<FilteredBuys>,
    count: usize,
) -> Vec<Assessment> {
    let store = judged(chain, sol, monthly_credits, is_mayhem, buys, count).await;
    std::mem::take(&mut *store.verdicts.lock().unwrap())
}

async fn judged(
    chain: FakeChain,
    sol: u64,
    monthly_credits: u64,
    is_mayhem: Option<bool>,
    buys: Option<FilteredBuys>,
    count: usize,
) -> FakeStore {
    judged_and_told(chain, sol, monthly_credits, is_mayhem, buys, None, count).await
}

async fn judged_and_told(
    chain: FakeChain,
    sol: u64,
    monthly_credits: u64,
    is_mayhem: Option<bool>,
    buys: Option<FilteredBuys>,
    alerts: Option<AlertSender>,
    count: usize,
) -> FakeStore {
    let created_at = unix_now() - 100;
    let token = NewToken {
        mint: MINT.into(),
        curve: "CURVE".into(),
        creator: [1; 32],
        created_at,
        is_mayhem,
    };
    let (sender, events) = analysis_channel(8);
    sender.send(AnalysisEvent::Launched(token));
    sender.send(curve(sol, created_at + 30));
    let config = AnalysisConfig {
        schedule: Schedule {
            first: 70,
            every: 60,
            window: 190,
        },
        max_tokens: 10,
        rules: Rules::default(),
        monthly_credits,
        follows_prices: true,
    };
    let store = FakeStore::default();
    let cancel = CancellationToken::new();
    let given = store.clone();
    let stop = cancel.clone();
    let task = tokio::spawn(async move {
        run_analysis(config, chain, store, buys, alerts, events, &stop).await;
    });
    while given.verdicts.lock().unwrap().len() < count {
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    cancel.cancel();
    task.await.unwrap();
    given
}

/// A chain on which [`trades`] make the token healthy.
fn healthy_chain() -> FakeChain {
    let chain = FakeChain::default();
    let all = trades(unix_now() - 100);
    chain.pages.lock().unwrap().push_back(page(&all, None));
    chain
}

/// A feed that gives these answers in turn, then says what it was asked.
fn feed(
    mut requests: mpsc::Receiver<FollowRequest>,
    answers: &'static [bool],
) -> JoinHandle<Vec<(String, Duration)>> {
    tokio::spawn(async move {
        let mut asked = Vec::new();
        while let Some(request) = requests.recv().await {
            let FollowRequest::Extend {
                mint,
                during,
                answer,
            } = request
            else {
                panic!("the analysis starts no follow-up");
            };
            answer.send(answers[asked.len()]).unwrap();
            asked.push((mint, during));
        }
        asked
    })
}

#[tokio::test(start_paused = true)]
async fn an_approved_token_is_bought_once_and_followed_until_its_sale() {
    let (signals, mut bought) = signal_channel(8);
    let (tracker, requests) = start_channel(8);
    let feed = feed(requests, &[true]);
    let buys = FilteredBuys::new(signals, tracker, &ValidPaperConfig::default());
    let given = verdicts(healthy_chain(), 10, 1_000_000, Some(false), Some(buys), 2).await;
    let signal = bought.try_recv().unwrap();
    assert_eq!((signal.mint.as_str(), signal.at), (MINT, given[0].at));
    assert_eq!(signal.strategy, PaperStrategy::Filtered);
    assert_eq!(signal.reasons, [FILTERED_REASON]);
    assert_eq!(
        feed.await.unwrap(),
        [(MINT.to_owned(), Duration::from_secs(190))]
    );
    assert_eq!(given[1].filters.status, Status::EligiblePaper);
    assert!(
        bought.try_recv().is_err(),
        "approved again, not bought again"
    );
}

#[tokio::test(start_paused = true)]
async fn a_token_whose_curve_is_not_followed_is_not_bought_but_asked_again() {
    let (signals, mut bought) = signal_channel(8);
    let (tracker, requests) = start_channel(8);
    let feed = feed(requests, &[false, true]);
    let buys = FilteredBuys::new(signals, tracker, &ValidPaperConfig::default());
    let given = verdicts(healthy_chain(), 10, 1_000_000, Some(false), Some(buys), 2).await;
    assert_eq!(bought.try_recv().unwrap().at, given[1].at);
    assert_eq!(feed.await.unwrap().len(), 2);
}

#[tokio::test(start_paused = true)]
async fn a_silent_feed_or_a_lost_signal_buys_nothing_and_blocks_no_verdict() {
    let (signals, mut bought) = signal_channel(8);
    let (tracker, _never_answered) = start_channel(8);
    let buys = FilteredBuys::new(signals, tracker, &ValidPaperConfig::default());
    verdicts(healthy_chain(), 10, 1_000_000, Some(false), Some(buys), 2).await;
    assert!(bought.try_recv().is_err());

    let (signals, bought) = signal_channel(8);
    drop(bought);
    let (tracker, requests) = start_channel(8);
    let feed = feed(requests, &[true, true]);
    let buys = FilteredBuys::new(signals, tracker, &ValidPaperConfig::default());
    verdicts(healthy_chain(), 10, 1_000_000, Some(false), Some(buys), 2).await;
    assert_eq!(feed.await.unwrap().len(), 2, "not taken as bought");
}

#[tokio::test(start_paused = true)]
async fn a_token_not_approved_or_maybe_mayhem_is_not_bought() {
    for (sol, is_mayhem) in [(1, Some(false)), (10, Some(true)), (10, None)] {
        let (signals, mut bought) = signal_channel(8);
        let (tracker, mut follows) = start_channel(8);
        let buys = FilteredBuys::new(signals, tracker, &ValidPaperConfig::default());
        verdicts(healthy_chain(), sol, 1_000_000, is_mayhem, Some(buys), 1).await;
        assert!(bought.try_recv().is_err(), "{sol} SOL, {is_mayhem:?}");
        assert!(follows.try_recv().is_err());
    }
}

#[tokio::test(start_paused = true)]
async fn the_operator_is_told_once_of_an_approved_token_and_never_of_another() {
    let (sender, mut alerts) = alert_channel(8);
    let told = Some(sender.clone());
    judged_and_told(healthy_chain(), 10, 1_000_000, None, None, told, 2).await;
    let text = alerts.try_recv().unwrap().text;
    for part in [
        "approved by the filters\nMINT\nScore: ",
        " confidence\n",
        "may be a mayhem token",
        "https://pump.fun/coin/MINT",
    ] {
        assert!(text.contains(part), "{text}");
    }
    assert!(alerts.try_recv().is_err(), "approved again, not told again");
    judged_and_told(healthy_chain(), 1, 1_000_000, None, None, Some(sender), 1).await;
    assert!(alerts.try_recv().is_err());
}

#[tokio::test(start_paused = true)]
async fn an_alert_that_was_lost_is_sent_with_the_next_verdict() {
    let (sender, mut alerts) = alert_channel(1);
    sender.send(Alert {
        at: 0,
        text: "in the way".into(),
    });
    let analysis = tokio::spawn(judged_and_told(
        healthy_chain(),
        10,
        1_000_000,
        Some(false),
        None,
        Some(sender),
        2,
    ));
    tokio::time::sleep(Duration::from_secs(30)).await; // after the first verdict
    assert_eq!(alerts.try_recv().unwrap().text, "in the way");
    analysis.await.unwrap();
    assert!(alerts.try_recv().unwrap().text.contains(MINT));
}

#[tokio::test(start_paused = true)]
async fn a_healthy_token_is_read_page_after_page_then_scored() {
    let chain = FakeChain::default();
    let trades = trades(unix_now() - 100);
    chain.pages.lock().unwrap().extend([
        page(&trades[..20], Some("190:0")),
        page(&trades[20..], None),
    ]);
    let verdict = first_verdict(chain.clone(), 10, 1_000_000).await;
    assert_eq!(
        chain.asked(),
        ["MINT", "CURVE None None", "CURVE None Some(\"190:0\")"]
    );
    assert_eq!(
        verdict.filters.status,
        Status::EligiblePaper,
        "{:?}",
        verdict.filters.reasons
    );
    assert_eq!(verdict.observation.distinct_buyers_5m.unwrap().value, 25);
    assert!(!verdict.is_final);
}

#[tokio::test(start_paused = true)]
async fn the_price_is_followed_from_the_final_verdict_rejected_or_not() {
    for (sol, status) in [(1, Status::Rejected), (10, Status::EligiblePaper)] {
        let store = judged(healthy_chain(), sol, 1_000_000, Some(false), None, 3).await;
        let last = store.verdicts.lock().unwrap().pop().unwrap();
        assert!(last.is_final);
        let followed = store.followed.lock().unwrap();
        let [start] = &followed[..] else {
            panic!("once: {followed:?}")
        };
        assert_eq!((start.curve.as_str(), start.at), ("CURVE", last.at));
        assert_eq!(start.status, last.filters.status);
        assert_eq!(start.status, status);
    }
}

#[tokio::test(start_paused = true)]
async fn a_token_without_enough_sol_costs_nothing() {
    let chain = FakeChain::default();
    let verdict = first_verdict(chain.clone(), 1, 1_000_000).await;
    assert_eq!(verdict.filters.status, Status::Rejected);
    assert!(chain.asked().is_empty());
}

#[tokio::test(start_paused = true)]
async fn a_node_that_fails_gives_no_green_light() {
    let chain = FakeChain {
        is_down: true,
        ..FakeChain::default()
    };
    let verdict = first_verdict(chain.clone(), 10, 1_000_000).await;
    assert_eq!(verdict.filters.status, Status::Quarantine);
    assert_eq!(chain.asked(), ["MINT"], "one question, no insistence");
}

#[tokio::test(start_paused = true)]
async fn spent_credits_stop_the_paid_calls() {
    let chain = FakeChain::default();
    let endless = page(&trades(unix_now() - 100)[..1], Some("0:0"));
    chain
        .pages
        .lock()
        .unwrap()
        .extend(std::iter::repeat_n(endless, 50));
    let verdict = first_verdict(chain.clone(), 10, 1).await;
    assert_eq!(verdict.filters.status, Status::Quarantine);
    assert_eq!(chain.asked().len(), 1, "one credit, spent on the mint");
    let rich = FakeChain {
        pages: chain.pages.clone(),
        ..FakeChain::default()
    };
    first_verdict(rich.clone(), 10, 1_000_000).await;
    assert_eq!(rich.asked().len(), 1 + MAX_PAGES);
}
