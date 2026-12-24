//! One trade on a bonding curve, and the launch it belongs to.

/// A wallet address, as the 32 bytes the chain holds.
pub type Wallet = [u8; 32];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Side {
    Buy,
    Sell,
}

/// A trade as Pump.fun reports it (`TradeEvent`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Trade {
    pub slot: u64,
    /// Block time, in Unix seconds.
    pub at: u64,
    pub wallet: Wallet,
    pub side: Side,
    /// What the curve received or paid, in lamports, fees excluded.
    pub sol_lamports: u64,
    pub tokens: u64,
    /// `virtual_token_reserves` of the curve once the trade is done.
    pub token_reserves_after: u64,
}

impl Trade {
    /// `virtual_token_reserves` before the trade; `None` when the numbers contradict each other.
    pub(super) fn token_reserves_before(&self) -> Option<u64> {
        match self.side {
            Side::Buy => self.token_reserves_after.checked_add(self.tokens),
            Side::Sell => self.token_reserves_after.checked_sub(self.tokens),
        }
    }
}

/// What is known of the token before its first trade.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Launch {
    pub creator: Wallet,
    pub created_slot: u64,
    /// `virtual_token_reserves` of the untouched curve ([`crate::curve::INITIAL_VIRTUAL_TOKEN_RESERVES`]
    /// unless the `Global` account says otherwise).
    pub initial_token_reserves: u64,
    /// The shares are parts of it: what the curve has not sold yet counts in the whole.
    pub total_supply: u64,
}
