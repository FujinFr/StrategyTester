//! What is known of a token from the chain: its trades, read page by page, and its mint.

use memecoin_core::curve::{INITIAL_VIRTUAL_TOKEN_RESERVES, TOKEN_TOTAL_SUPPLY};
use memecoin_core::{
    CurveState, DEFAULT_EARLY_SLOTS, Launch, Measured, TokenObservation, Trade, observe_trades,
};

use super::NewToken;
use crate::integrations::solana_rpc::{MintAccount, Page, Position};

/// Grows with each reading of the chain, from the creation of the token.
#[derive(Debug, Clone, Default)]
pub struct History {
    trades: Vec<Trade>,
    /// Slot of the first trade. Not that of the oldest transaction: anyone can send dust to the address
    /// of a curve before it exists, which would hide the first buyers.
    first_trade_slot: Option<u64>,
    last: Option<Position>,
    mint: Option<Measured<MintAccount>>,
    /// The filtered strategy of the simulator bought the token: it does so once.
    pub is_bought: bool,
    /// The operator was told that the filters approve the token: once is enough.
    pub is_announced: bool,
}

impl History {
    /// Where to go on reading. The last slot is read again: it may have had more to come.
    pub fn from_slot(&self) -> Option<u64> {
        self.last.map(|last| last.slot)
    }

    /// Adds the trades of `mint`. What was already read is left out.
    pub fn add_page(&mut self, page: Page, mint: &str) {
        for (position, trades) in page.transactions {
            if self.last.is_some_and(|last| position <= last) {
                continue;
            }
            self.last = Some(position);
            let read: usize = self.trades.len();
            let of_this_token = trades.into_iter().filter(|event| event.mint == mint);
            self.trades.extend(of_this_token.map(|event| event.trade));
            if self.trades.len() > read {
                self.first_trade_slot.get_or_insert(position.slot);
            }
        }
    }

    pub fn set_mint(&mut self, account: MintAccount, now: u64) {
        self.mint = Some(Measured {
            value: account,
            observed_at: now,
        });
    }

    /// A given up authority never comes back: only an active one is worth asking again.
    pub fn needs_mint(&self) -> bool {
        self.mint.is_none_or(|mint| {
            let authorities = mint.value.authorities;
            authorities.mint_active || authorities.freeze_active
        })
    }

    /// Everything measured on `token` at `now` (Unix seconds).
    pub fn observe(
        &self,
        token: &NewToken,
        curve: Option<Measured<CurveState>>,
        now: u64,
    ) -> TokenObservation {
        let known_until: Option<u64> = self.known_until(curve, now);
        let mut observation: TokenObservation = match (self.launch(token), known_until) {
            (Some(launch), Some(until)) => {
                observe_trades(&launch, &self.trades, DEFAULT_EARLY_SLOTS, until)
            }
            _ => TokenObservation::default(),
        };
        observation.created_at = Some(token.created_at);
        // A curve that agrees with the trades read until now has not moved since it was received.
        let is_confirmed = known_until == Some(now) && !self.trades.is_empty();
        observation.curve = curve.map(|curve| match is_confirmed {
            true => Measured {
                observed_at: now,
                ..curve
            },
            false => curve,
        });
        observation.authorities = self.mint.map(|mint| Measured {
            value: mint.value.authorities,
            observed_at: if self.needs_mint() {
                mint.observed_at
            } else {
                now
            },
        });
        observation
    }

    /// Until when the trades are all known. When they end where the curve is, nothing is missing up
    /// to now. Otherwise (a token that trades faster than it is read, an index that lags), what came
    /// after the last trade is unknown, not silent.
    fn known_until(&self, curve: Option<Measured<CurveState>>, now: u64) -> Option<u64> {
        let last: &Trade = self.trades.last()?;
        let is_up_to_date = curve
            .is_some_and(|curve| curve.value.virtual_token_reserves == last.token_reserves_after);
        Some(if is_up_to_date { now } else { last.at.min(now) })
    }

    /// `None` until a trade and the mint have been read.
    fn launch(&self, token: &NewToken) -> Option<Launch> {
        Some(Launch {
            creator: token.creator,
            created_slot: self.first_trade_slot?,
            initial_token_reserves: INITIAL_VIRTUAL_TOKEN_RESERVES,
            // In "mayhem" mode as many tokens again are minted, outside of the curve: shares of the
            // whole would make every holder look half as big.
            total_supply: self.mint?.value.supply.min(TOKEN_TOTAL_SUPPLY),
        })
    }
}

#[cfg(test)]
mod tests {
    use memecoin_core::{Authorities, Side};

    use super::*;
    use crate::integrations::pumpfun::TradeEvent;

    const NOW: u64 = 1_800_000_070;
    const START: u64 = INITIAL_VIRTUAL_TOKEN_RESERVES;
    /// 1 % of the supply.
    const ONE_PERCENT: u64 = TOKEN_TOTAL_SUPPLY / 100;

    fn token() -> NewToken {
        NewToken {
            mint: "MINT".into(),
            curve: "CURVE".into(),
            creator: [1; 32],
            created_at: NOW - 70,
            is_mayhem: Some(false),
        }
    }

    fn buy(wallet: u8, at: u64, reserves_after: u64) -> TradeEvent {
        TradeEvent {
            mint: "MINT".into(),
            trade: Trade {
                slot: 0,
                at,
                wallet: [wallet; 32],
                side: Side::Buy,
                sol_lamports: 1_000_000_000,
                tokens: ONE_PERCENT,
                token_reserves_after: reserves_after,
            },
        }
    }

    fn page(transactions: Vec<(u64, u64, Vec<TradeEvent>)>) -> Page {
        Page {
            transactions: transactions
                .into_iter()
                .map(|(slot, index, mut trades)| {
                    trades.iter_mut().for_each(|event| event.trade.slot = slot);
                    (Position { slot, index }, trades)
                })
                .collect(),
            ..Page::default()
        }
    }

    fn curve(token_reserves: u64, observed_at: u64) -> Option<Measured<CurveState>> {
        let value = CurveState {
            virtual_sol_reserves: 32_000_000_000,
            virtual_token_reserves: token_reserves,
            real_sol_reserves: 2_000_000_000,
            real_token_reserves: 700_000_000_000_000,
            complete: false,
        };
        Some(Measured { value, observed_at })
    }

    fn mint(is_active: bool) -> MintAccount {
        MintAccount {
            supply: 2 * TOKEN_TOTAL_SUPPLY,
            authorities: Authorities {
                mint_active: is_active,
                freeze_active: false,
            },
        }
    }

    fn two_buys() -> History {
        let mut history = History::default();
        history.set_mint(mint(false), NOW - 30);
        let first = buy(1, NOW - 69, START - ONE_PERCENT);
        let second = buy(2, NOW - 40, START - 2 * ONE_PERCENT);
        history.add_page(
            page(vec![(10, 1, vec![first]), (90, 0, vec![second])]),
            "MINT",
        );
        history
    }

    #[test]
    fn trades_that_end_where_the_curve_is_are_known_until_now() {
        let seen = two_buys().observe(&token(), curve(START - 2 * ONE_PERCENT, NOW - 65), NOW);
        let buyers = seen.distinct_buyers_5m.unwrap();
        assert_eq!((buyers.value, buyers.observed_at), (2, NOW));
        assert_eq!(
            seen.creator_share_bps.unwrap().value,
            100,
            "of 1 B, not 2 B"
        );
        assert_eq!(seen.early_buy_share_bps.unwrap().value, 100);
        assert_eq!(seen.curve.unwrap().observed_at, NOW, "still true");
        assert_eq!(
            seen.authorities.unwrap().observed_at,
            NOW,
            "given up for good"
        );
    }

    #[test]
    fn a_transfer_sent_before_the_launch_does_not_hide_the_first_buyers() {
        let mut history = History::default();
        history.set_mint(mint(false), NOW);
        let first = buy(2, NOW - 40, START - ONE_PERCENT);
        history.add_page(page(vec![(10, 0, vec![]), (90, 0, vec![first])]), "MINT");
        let seen = history.observe(&token(), curve(START - ONE_PERCENT, NOW), NOW);
        assert_eq!(seen.early_buy_share_bps.unwrap().value, 100);
    }

    #[test]
    fn trades_behind_the_curve_are_dated_from_the_last_one() {
        let seen = two_buys().observe(&token(), curve(START - 5 * ONE_PERCENT, NOW - 5), NOW);
        assert_eq!(seen.distinct_buyers_5m.unwrap().observed_at, NOW - 40);
        assert_eq!(seen.curve.unwrap().observed_at, NOW - 5);
    }

    #[test]
    fn a_page_read_twice_counts_once_and_other_tokens_do_not() {
        let mut history = two_buys();
        assert_eq!(history.from_slot(), Some(90));
        let again = buy(2, NOW - 40, START - 2 * ONE_PERCENT);
        let mut other = buy(3, NOW - 30, 5);
        other.mint = "OTHER".into();
        let third = buy(3, NOW - 30, START - 3 * ONE_PERCENT);
        let next = page(vec![(90, 0, vec![again]), (90, 1, vec![other, third])]);
        history.add_page(next, "MINT");
        let seen = history.observe(&token(), curve(START - 3 * ONE_PERCENT, NOW), NOW);
        assert_eq!(seen.trades_5m.unwrap().value, 3);
        assert_eq!(seen.top10_share_bps.unwrap().value, 300);
    }

    #[test]
    fn nothing_read_is_nothing_measured() {
        let seen = History::default().observe(&token(), curve(START, NOW - 65), NOW);
        assert_eq!(seen.curve.unwrap().observed_at, NOW - 65);
        let expected = TokenObservation {
            created_at: Some(NOW - 70),
            curve: seen.curve,
            ..TokenObservation::default()
        };
        assert_eq!(seen, expected);
    }

    #[test]
    fn only_an_active_authority_is_asked_again() {
        let mut history = History::default();
        assert!(history.needs_mint());
        history.set_mint(mint(true), NOW - 30);
        assert!(history.needs_mint());
        let seen = history.observe(&token(), None, NOW).authorities.unwrap();
        assert_eq!(seen.observed_at, NOW - 30);
        history.set_mint(mint(false), NOW);
        assert!(!history.needs_mint());
    }
}
