use proptest::prelude::*;

use super::*;
use crate::curve::{INITIAL_VIRTUAL_TOKEN_RESERVES, LAMPORTS_PER_SOL, TOKEN_TOTAL_SUPPLY};
use crate::filters::{Criterion, Measured, Reason, TokenObservation, ValidConfig, evaluate};

const CREATED_AT: u64 = 1_800_000_000;
const CREATED_SLOT: u64 = 1_000;
const CREATOR: Wallet = [1; 32];
/// 1 % of the supply.
const PERCENT: u64 = TOKEN_TOTAL_SUPPLY / 100;

fn launch() -> Launch {
    Launch {
        creator: CREATOR,
        created_slot: CREATED_SLOT,
        initial_token_reserves: INITIAL_VIRTUAL_TOKEN_RESERVES,
        total_supply: TOKEN_TOTAL_SUPPLY,
    }
}

fn wallet(n: u8) -> Wallet {
    [n; 32]
}

/// `(seconds after the creation, wallet, side, tokens, lamports)`; 2 slots a second, no trade missing.
type Step = (u64, Wallet, Side, u64, u64);

fn chain(steps: &[Step]) -> Vec<Trade> {
    let mut reserves: u64 = INITIAL_VIRTUAL_TOKEN_RESERVES;
    steps
        .iter()
        .map(|&(secs, wallet, side, tokens, sol_lamports)| {
            reserves = match side {
                Side::Buy => reserves - tokens,
                Side::Sell => reserves + tokens,
            };
            Trade {
                slot: CREATED_SLOT + 2 * secs,
                at: CREATED_AT + secs,
                wallet,
                side,
                sol_lamports,
                tokens,
                token_reserves_after: reserves,
            }
        })
        .collect()
}

fn observe(trades: &[Trade], secs: u64) -> TokenObservation {
    observe_trades(&launch(), trades, DEFAULT_EARLY_SLOTS, CREATED_AT + secs)
}

fn value<T: Copy>(measure: Option<Measured<T>>) -> Option<T> {
    measure.map(|m| m.value)
}

/// The creator buys 5 %, a sniper 3 %, two later buyers 1 % and 2 %; the creator sells 1 %.
fn usual() -> Vec<Trade> {
    chain(&[
        (0, CREATOR, Side::Buy, 5 * PERCENT, 500),
        (1, wallet(2), Side::Buy, 3 * PERCENT, 300),
        (20, wallet(3), Side::Buy, PERCENT, 100),
        (30, CREATOR, Side::Sell, PERCENT, 100),
        (40, wallet(4), Side::Buy, 2 * PERCENT, 200),
    ])
}

#[test]
fn a_full_history_gives_every_measure() {
    let seen = observe(&usual(), 60);
    assert_eq!(value(seen.distinct_buyers_5m), Some(4));
    assert_eq!(value(seen.distinct_sellers_5m), Some(1));
    assert_eq!(value(seen.trades_5m), Some(5));
    assert_eq!(value(seen.volume_5m_lamports), Some(1_200));
    assert_eq!(value(seen.round_trip_share_bps), Some(5_000)); // the creator: 600 of 1 200
    assert_eq!(value(seen.creator_share_bps), Some(400));
    assert_eq!(value(seen.creator_sold_bps), Some(2_000));
    assert_eq!(value(seen.early_buy_share_bps), Some(800));
    assert_eq!(value(seen.top10_share_bps), Some(1_000));
    assert_eq!(seen.trades_5m.unwrap().observed_at, CREATED_AT + 60);
    assert_eq!(
        (seen.created_at, seen.curve, seen.authorities),
        (None, None, None)
    );
}

#[test]
fn a_token_nobody_trades_is_measured_as_such() {
    let seen = observe(&[], 60);
    assert_eq!(value(seen.distinct_buyers_5m), Some(0));
    assert_eq!(value(seen.volume_5m_lamports), Some(0));
    assert_eq!(value(seen.round_trip_share_bps), Some(0));
    assert_eq!(value(seen.creator_sold_bps), Some(0));
    assert_eq!(value(seen.top10_share_bps), Some(0));
}

#[test]
fn the_flow_only_counts_the_last_five_minutes_the_holdings_everything() {
    let trades = chain(&[
        (0, CREATOR, Side::Buy, 5 * PERCENT, 500),
        (99, wallet(2), Side::Buy, PERCENT, 100),
        (100, wallet(3), Side::Buy, PERCENT, 70),
    ]);
    let seen = observe(&trades, 400);
    assert_eq!(value(seen.distinct_buyers_5m), Some(1)); // the trade exactly 5 min old is in
    assert_eq!(value(seen.volume_5m_lamports), Some(70));
    assert_eq!(value(seen.top10_share_bps), Some(700));
}

#[test]
fn only_the_ten_largest_holders_count() {
    let steps: Vec<Step> = (2..=13)
        .map(|n| (10, wallet(n), Side::Buy, u64::from(n) * PERCENT / 2, 1))
        .collect();
    // 4 + 5 + … + 13 = 85 halves of a percent
    assert_eq!(
        value(observe(&chain(&steps), 60).top10_share_bps),
        Some(4_250)
    );
}

#[test]
fn a_buy_is_early_up_to_the_last_early_slot() {
    let mut trades = chain(&[
        (1, wallet(2), Side::Buy, PERCENT, 1),
        (1, wallet(3), Side::Buy, PERCENT, 1),
    ]);
    trades[0].slot = CREATED_SLOT + DEFAULT_EARLY_SLOTS;
    trades[1].slot = CREATED_SLOT + DEFAULT_EARLY_SLOTS + 1;
    assert_eq!(value(observe(&trades, 60).early_buy_share_bps), Some(100));
}

#[test]
fn an_early_buy_stays_early_once_sold() {
    let trades = chain(&[
        (0, wallet(2), Side::Buy, 3 * PERCENT, 1),
        (2, wallet(2), Side::Sell, 3 * PERCENT, 1),
    ]);
    let seen = observe(&trades, 60);
    assert_eq!(value(seen.early_buy_share_bps), Some(300));
    assert_eq!(value(seen.top10_share_bps), Some(0));
}

#[test]
fn a_creator_selling_tokens_received_elsewhere_has_sold_everything() {
    let trades = chain(&[
        (0, wallet(2), Side::Buy, 3 * PERCENT, 1),
        (9, CREATOR, Side::Sell, 2 * PERCENT, 1),
    ]);
    let seen = observe(&trades, 60);
    assert_eq!(value(seen.creator_sold_bps), Some(10_000));
    assert_eq!(value(seen.creator_share_bps), Some(0));
}

#[test]
fn a_missing_trade_leaves_nothing_to_say_about_the_holders() {
    for missing in 0..usual().len() - 1 {
        let mut trades = usual();
        trades.remove(missing);
        let seen = observe(&trades, 60);
        assert_eq!(seen, TokenObservation::default(), "without trade {missing}");
    }
}

/// The last trade has no successor to betray its absence: only the next one will.
#[test]
fn a_missing_last_trade_is_seen_at_the_next_one() {
    let mut trades = usual();
    trades.remove(3);
    assert_eq!(observe(&trades[..3], 35).creator_sold_bps.unwrap().value, 0);
    assert_eq!(observe(&trades, 60).creator_sold_bps, None);
}

#[test]
fn five_minutes_after_a_gap_the_flow_is_known_again_not_the_holders() {
    let mut trades = usual();
    trades.remove(1); // seen missing at the trade of second 20
    assert_eq!(observe(&trades, 320).distinct_buyers_5m, None);
    let seen = observe(&trades, 321);
    assert_eq!(value(seen.distinct_buyers_5m), Some(1));
    assert_eq!(seen.top10_share_bps, None);
}

#[test]
fn contradictory_numbers_count_as_a_gap() {
    let mut trades = usual();
    trades[0].token_reserves_after = u64::MAX;
    assert_eq!(observe(&trades, 60), TokenObservation::default());
}

/// End to end: the filters judge the measures, and quarantine what a gap took away.
#[test]
fn the_filters_read_the_measures() {
    let config = ValidConfig::default();
    let trades = chain(&[(0, CREATOR, Side::Buy, 11 * PERCENT, LAMPORTS_PER_SOL)]);
    let now = CREATED_AT + 60;
    let judge = |trades: &[Trade]| evaluate(&observe(trades, 60), &config, now).reasons;
    let of_trades = [
        Criterion::Buyers,
        Criterion::CreatorShare,
        Criterion::EarlyBuys,
        Criterion::TopHolders,
        Criterion::CreatorSells,
    ];
    let missing = |reasons: &[Reason]| {
        let is_missing = |criterion: &Criterion| {
            reasons.contains(&Reason::Missing {
                criterion: *criterion,
            })
        };
        of_trades.iter().filter(|c| is_missing(c)).count()
    };
    let reasons = judge(&trades);
    assert!(reasons.contains(&Reason::AboveMaximum {
        criterion: Criterion::CreatorShare,
        value: 1_100,
        max: 1_000,
    }));
    assert_eq!(missing(&reasons), 0);
    assert_eq!(missing(&judge(&usual()[1..])), of_trades.len());
}

fn any_trade() -> impl Strategy<Value = Trade> {
    (any::<[u64; 5]>(), 0u8..4, any::<bool>()).prop_map(|(n, who, buys)| Trade {
        slot: n[0],
        at: n[1],
        wallet: wallet(who),
        side: if buys { Side::Buy } else { Side::Sell },
        sol_lamports: n[2],
        tokens: n[3],
        token_reserves_after: n[4],
    })
}

fn any_history() -> impl Strategy<Value = Vec<Trade>> {
    let step = (0u8..4, any::<bool>(), 1..PERCENT);
    proptest::collection::vec(step, 0..40).prop_map(|steps| {
        let steps: Vec<Step> = steps
            .into_iter()
            .map(|(who, buys, tokens)| {
                let side = if buys { Side::Buy } else { Side::Sell };
                (9, wallet(who), side, tokens, tokens)
            })
            .collect();
        chain(&steps)
    })
}

fn shares(seen: &TokenObservation) -> Vec<u32> {
    let all = [
        seen.creator_share_bps,
        seen.creator_sold_bps,
        seen.early_buy_share_bps,
        seen.top10_share_bps,
        seen.round_trip_share_bps,
    ];
    all.into_iter().filter_map(value).collect()
}

proptest! {
    /// Trades that do not follow each other, full of absurd numbers.
    #[test]
    fn absurd_trades_never_panic(
        trades in proptest::collection::vec(any_trade(), 0..20),
        supply in any::<u64>(),
        now in any::<u64>(),
    ) {
        let launch = Launch { total_supply: supply, ..launch() };
        let seen = observe_trades(&launch, &trades, u64::MAX, now);
        prop_assert!(shares(&seen).iter().all(|&share| share <= 10_000));
    }

    /// Also when wallets sell more than they bought, or buy more than the supply.
    #[test]
    fn a_share_is_never_above_the_whole(trades in any_history(), supply in 0..TOKEN_TOTAL_SUPPLY) {
        let launch = Launch { total_supply: supply, ..launch() };
        let seen = observe_trades(&launch, &trades, DEFAULT_EARLY_SLOTS, CREATED_AT + 60);
        prop_assert_eq!(shares(&seen).len(), 5);
        prop_assert!(shares(&seen).iter().all(|&share| share <= 10_000));
    }

    /// Without a missing trade, what the wallets hold is what the curve sold.
    #[test]
    fn a_full_history_is_always_recognised(
        buys in proptest::collection::vec((2u8..12, 1u64..PERCENT), 1..40),
    ) {
        let steps: Vec<Step> = buys.iter().map(|&(who, tokens)| (9, wallet(who), Side::Buy, tokens, 1)).collect();
        let sold: u64 = buys.iter().map(|&(_, tokens)| tokens).sum();
        let top10 = observe(&chain(&steps), 60).top10_share_bps.unwrap().value;
        prop_assert_eq!(u64::from(top10), sold * 10_000 / TOKEN_TOTAL_SUPPLY);
    }
}
