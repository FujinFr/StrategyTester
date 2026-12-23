use std::collections::VecDeque;

use memecoin_core::curve::{INITIAL_VIRTUAL_TOKEN_RESERVES, TOKEN_TOTAL_SUPPLY};
use memecoin_core::{Authorities, CurveState, Measured, Side, Status, Trade};
use mongodb::error::Error;

use super::super::analysis_sink::analysis_channel;
use super::*;
use crate::integrations::pumpfun::TradeEvent;
use crate::integrations::solana_rpc::{MintAccount, Position};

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
struct FakeStore(Arc<Mutex<Vec<Assessment>>>);

impl AssessmentStorage for FakeStore {
    async fn save(&self, assessment: &Assessment) -> Result<(), Error> {
        self.0.lock().unwrap().push(assessment.clone());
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

/// Launches a token 100 s old, sends its curve, and returns its first verdict.
async fn first_verdict(chain: FakeChain, sol: u64, monthly_credits: u64) -> Assessment {
    let created_at = unix_now() - 100;
    let token = NewToken {
        mint: MINT.into(),
        curve: "CURVE".into(),
        creator: [1; 32],
        created_at,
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
    };
    let store = FakeStore::default();
    let cancel = CancellationToken::new();
    let verdicts = store.clone();
    let stop = cancel.clone();
    let task = tokio::spawn(async move {
        run_analysis(config, chain, store, events, &stop).await;
    });
    while verdicts.0.lock().unwrap().is_empty() {
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    cancel.cancel();
    task.await.unwrap();
    verdicts.0.lock().unwrap().remove(0)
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
