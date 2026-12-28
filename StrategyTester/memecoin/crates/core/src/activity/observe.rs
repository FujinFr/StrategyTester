//! Turns the trades of a token into the measures the filters and the score read.

use std::collections::HashMap;

use super::coverage::Coverage;
use super::trade::{Launch, Side, Trade, Wallet};
use crate::curve::FULL_BPS;
use crate::filters::{Bps, Measured, TokenObservation};

/// The `_5m` measures of [`TokenObservation`].
const WINDOW_SECS: u64 = 5 * 60;
const TOP_HOLDERS: usize = 10;

/// Slots after the creation in which a buy still counts as early: about 2 s, the time of a bundle or
/// a sniper, not of somebody reading the page. The creator's own first buy counts: it is the first of
/// them. A starting value.
pub const DEFAULT_EARLY_SLOTS: u64 = 5;

/// Measures `trades`, given in chain order and holding everything received up to `now` (Unix seconds).
/// `now` must be an instant at which the feed was alive: silence is read as "nobody traded".
///
/// The other fields of the observation (age, curve, authorities) are left to the caller.
///
/// Only trades on the curve are seen. Tokens sent from a wallet to another still count as held by the
/// first one, so several wallets fed by one are seen as one, and the other way round is not detected.
pub fn observe_trades(
    launch: &Launch,
    trades: &[Trade],
    early_slots: u64,
    now: u64,
) -> TokenObservation {
    let coverage = Coverage::of(launch, trades);
    let window_start: u64 = now.saturating_sub(WINDOW_SECS);
    let mut observation = TokenObservation::default();
    if coverage.reaches(window_start) {
        let recent = trades.iter().filter(|trade| trade.at >= window_start);
        add_flow(&mut observation, &Accounts::of(recent), now);
    }
    if coverage.is_complete() {
        add_holdings(&mut observation, launch, trades, early_slots, now);
    }
    observation
}

fn add_flow(observation: &mut TokenObservation, accounts: &Accounts, now: u64) {
    let both_ways = accounts.iter().filter(|a| a.buys > 0 && a.sells > 0);
    let round_trips: u128 = both_ways.map(|a| a.lamports).sum();
    let volume: u128 = accounts.iter().map(|a| a.lamports).sum();
    let count = |is_counted: fn(&Account) -> bool| {
        saturate(accounts.iter().filter(|a| is_counted(a)).count())
    };
    let trades: usize = accounts.iter().map(|a| a.buys + a.sells).sum();

    observation.distinct_buyers_5m = measured(count(|a| a.buys > 0), now);
    observation.distinct_sellers_5m = measured(count(|a| a.sells > 0), now);
    observation.trades_5m = measured(saturate(trades), now);
    observation.volume_5m_lamports = measured(u64::try_from(volume).unwrap_or(u64::MAX), now);
    observation.round_trip_share_bps = measured(share(round_trips, volume), now);
}

fn add_holdings(
    observation: &mut TokenObservation,
    launch: &Launch,
    trades: &[Trade],
    early_slots: u64,
    now: u64,
) {
    let supply = u128::from(launch.total_supply);
    let accounts = Accounts::of(trades.iter());
    let creator: Account = accounts.get(&launch.creator);
    let last_early_slot: u64 = launch.created_slot.saturating_add(early_slots);
    let early: u128 = trades
        .iter()
        .filter(|trade| trade.side == Side::Buy && trade.slot <= last_early_slot)
        .map(|trade| u128::from(trade.tokens))
        .sum();
    let mut held: Vec<u128> = accounts.iter().map(Account::held).collect();
    held.sort_unstable_by(|a, b| b.cmp(a));

    observation.creator_share_bps = measured(share(creator.held(), supply), now);
    observation.creator_sold_bps = measured(share(creator.sold, creator.bought), now);
    observation.early_buy_share_bps = measured(share(early, supply), now);
    observation.top10_share_bps = measured(share(held.iter().take(TOP_HOLDERS).sum(), supply), now);
}

/// What one wallet did.
#[derive(Debug, Clone, Copy, Default)]
struct Account {
    buys: usize,
    sells: usize,
    bought: u128,
    sold: u128,
    /// Bought and sold together.
    lamports: u128,
}

impl Account {
    /// A wallet can sell more than it bought when another one sent it tokens: it holds none.
    fn held(&self) -> u128 {
        self.bought.saturating_sub(self.sold)
    }
}

struct Accounts(HashMap<Wallet, Account>);

impl Accounts {
    fn of<'a>(trades: impl Iterator<Item = &'a Trade>) -> Self {
        let mut accounts: HashMap<Wallet, Account> = HashMap::new();
        for trade in trades {
            let account = accounts.entry(trade.wallet).or_default();
            let tokens = u128::from(trade.tokens);
            match trade.side {
                Side::Buy => {
                    (account.buys, account.bought) = (account.buys + 1, account.bought + tokens)
                }
                Side::Sell => {
                    (account.sells, account.sold) = (account.sells + 1, account.sold + tokens)
                }
            }
            account.lamports += u128::from(trade.sol_lamports);
        }
        Self(accounts)
    }

    fn iter(&self) -> impl Iterator<Item = &Account> {
        self.0.values()
    }

    fn get(&self, wallet: &Wallet) -> Account {
        self.0.get(wallet).copied().unwrap_or_default()
    }
}

/// `part / whole` in basis points, at most 100 %. A part of nothing is 0, except when there is a part:
/// a creator who sells tokens they never bought here has sold everything they are known to have.
fn share(part: u128, whole: u128) -> Bps {
    let full = u128::from(FULL_BPS);
    let bps: u128 = match part.saturating_mul(full).checked_div(whole) {
        Some(bps) => bps.min(full),
        None if part > 0 => full,
        None => 0,
    };
    saturate(bps)
}

fn saturate(count: impl TryInto<u32>) -> u32 {
    count.try_into().unwrap_or(u32::MAX)
}

fn measured<T>(value: T, now: u64) -> Option<Measured<T>> {
    Some(Measured {
        value,
        observed_at: now,
    })
}
