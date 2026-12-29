use std::collections::BTreeMap;

/// Below this, the SOL given may be the rent of the accounts a transaction opens, not a price.
pub const MIN_PAID_LAMPORTS: u64 = 5_000_000;

const WRAPPED_SOL: &str = "So11111111111111111111111111111111111111112";
/// USDC and USDT, both with 6 decimals.
const STABLECOINS: [&str; 2] = [
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
];

/// What one transaction changed for one wallet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WalletChanges {
    /// The wallet paid the fee, so it signed.
    pub is_fee_payer: bool,
    pub fee_lamports: u64,
    /// SOL of the wallet **and of its token accounts**, fee included: the rent of an account the wallet
    /// opens for itself, or the SOL it wraps, only moves from one to the other.
    pub sol_lamports: i128,
    /// The same token may come several times (several accounts).
    pub tokens: Vec<TokenChange>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenChange {
    pub mint: String,
    /// Base units, negative when the wallet gave some.
    pub amount: i128,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WalletAction {
    Buy {
        mint: String,
        amount: u64,
        paid: Payment,
    },
    /// Never counted as a purchase. `mint`: the token gained, when there is only one.
    Unclassified {
        mint: Option<String>,
        doubt: Doubt,
    },
    NotABuy,
}

/// What was given for the token, fee of the transaction left out. At least one of the two.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Payment {
    /// Tips and the fees of the trading platform included: they cannot be told from the price.
    pub lamports: Option<u64>,
    /// USDC and USDT, millionths of a dollar.
    pub stable_units: Option<u64>,
}

/// Why it cannot be called a purchase. Written in English by `wording`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Doubt {
    SeveralTokensGained,
    /// Token against token: no price in SOL.
    TokenGiven,
    /// Someone else paid the fee: the wallet may not have signed.
    NotFeePayer,
    PaidTooLittle {
        lamports: u64,
    },
    /// More than a u64 holds: not a real token amount.
    AmountTooLarge,
}

/// Reads the net changes of one wallet.
pub fn classify(changes: &WalletChanges) -> WalletAction {
    let net: BTreeMap<&str, i128> = net_by_mint(&changes.tokens);
    let gained: Vec<(&str, i128)> = traded(&net).filter(|(_, amount)| *amount > 0).collect();
    let spent: Spent = Spent::new(changes, &net);
    let gave_token: bool = traded(&net).any(|(_, amount)| amount < 0);
    let Some(&(mint, amount)) = gained.first() else {
        return WalletAction::NotABuy;
    };
    if !spent.is_something() && !gave_token {
        return WalletAction::NotABuy;
    }
    let unclassified = |mint: Option<&str>, doubt| WalletAction::Unclassified {
        mint: mint.map(str::to_owned),
        doubt,
    };
    if gained.len() > 1 {
        return unclassified(None, Doubt::SeveralTokensGained);
    }
    if gave_token {
        return unclassified(Some(mint), Doubt::TokenGiven);
    }
    if !changes.is_fee_payer {
        return unclassified(Some(mint), Doubt::NotFeePayer);
    }
    match (spent.payment(), u64::try_from(amount)) {
        (Err(doubt), _) => unclassified(Some(mint), doubt),
        (_, Err(_)) => unclassified(Some(mint), Doubt::AmountTooLarge),
        (Ok(paid), Ok(amount)) => WalletAction::Buy {
            mint: mint.to_owned(),
            amount,
            paid,
        },
    }
}

/// Saturating: the amounts come from outside, and no real one is near the limits.
fn net_by_mint(tokens: &[TokenChange]) -> BTreeMap<&str, i128> {
    let mut net: BTreeMap<&str, i128> = BTreeMap::new();
    for change in tokens {
        let total = net.entry(&change.mint).or_default();
        *total = total.saturating_add(change.amount);
    }
    net
}

/// The tokens that are neither money nor wrapped SOL.
fn traded<'a>(net: &BTreeMap<&'a str, i128>) -> impl Iterator<Item = (&'a str, i128)> {
    net.iter()
        .map(|(mint, amount)| (*mint, *amount))
        .filter(|(mint, _)| *mint != WRAPPED_SOL && !STABLECOINS.contains(mint))
}

/// What left the wallet; negative when it received.
struct Spent {
    lamports: i128,
    stable_units: i128,
}

impl Spent {
    fn new(changes: &WalletChanges, net: &BTreeMap<&str, i128>) -> Self {
        let fee: u64 = if changes.is_fee_payer {
            changes.fee_lamports
        } else {
            0
        };
        let stable = STABLECOINS.iter().filter_map(|mint| net.get(mint));
        Self {
            lamports: 0_i128
                .saturating_sub(changes.sol_lamports)
                .saturating_sub(fee.into()),
            stable_units: stable.fold(0_i128, |total, amount| total.saturating_sub(*amount)),
        }
    }

    fn is_something(&self) -> bool {
        self.lamports > 0 || self.stable_units > 0
    }

    fn payment(&self) -> Result<Payment, Doubt> {
        let lamports = positive(self.lamports)?;
        let stable_units = positive(self.stable_units)?;
        let sol_price = lamports.filter(|paid| *paid >= MIN_PAID_LAMPORTS);
        if sol_price.is_none() && stable_units.is_none() {
            return Err(Doubt::PaidTooLittle {
                lamports: lamports.unwrap_or(0),
            });
        }
        Ok(Payment {
            lamports: sol_price,
            stable_units,
        })
    }
}

fn positive(amount: i128) -> Result<Option<u64>, Doubt> {
    if amount <= 0 {
        return Ok(None);
    }
    u64::try_from(amount)
        .map(Some)
        .map_err(|_| Doubt::AmountTooLarge)
}
