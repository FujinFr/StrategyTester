//! What is worth a message to the operator, and its words. Plain text: nothing in it is read as formatting.
//!
//! The name and the symbol of a token are left out: its creator chooses them, and a messaging application turns an
//! address written there into a link.

use memecoin_core::curve::LAMPORTS_PER_SOL;
use memecoin_core::{Payment, Score, ScoreReport, Status};

use super::{Assessment, NewToken};

/// USDC and USDT are counted in millionths.
const UNITS_PER_DOLLAR: u64 = 1_000_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Alert {
    /// Unix seconds of what it tells: an old one is no news.
    pub at: u64,
    pub text: String,
}

impl Alert {
    /// `None` unless the filters approve the token.
    pub fn approved(token: &NewToken, verdict: &Assessment) -> Option<Self> {
        let ScoreReport::Scored(score) = &verdict.score else {
            return None;
        };
        if verdict.filters.status != Status::EligiblePaper {
            return None;
        }
        let mint: &str = &token.mint;
        let mut lines = vec![
            "Token approved by the filters".to_owned(),
            mint.to_owned(),
            score_line(score),
        ];
        lines.extend(score.risks.iter().map(|risk| format!("Risk: {risk}")));
        lines.extend(mayhem_line(token.is_mayhem).map(str::to_owned));
        lines.push(format!("https://pump.fun/coin/{mint}"));
        lines.push("A measure, not advice: nothing was bought for real.".to_owned());
        Some(Self {
            at: verdict.at,
            text: lines.join("\n"),
        })
    }

    pub fn wallet_bought(
        wallet: &str,
        mint: &str,
        paid: &Payment,
        signature: &str,
        at: u64,
    ) -> Self {
        let lines = [
            "A watched wallet bought a token".to_owned(),
            format!("Wallet: {wallet}"),
            format!("Token: {mint}"),
            format!("Paid: {}", payment(paid)),
            format!("https://solscan.io/tx/{signature}"),
        ];
        Self {
            at,
            text: lines.join("\n"),
        }
    }
}

/// Never the total alone: what was not measured earns no points.
fn score_line(score: &Score) -> String {
    let confidence: &str = score.confidence.level.name();
    format!("Score: {} of 100, {confidence} confidence", score.total)
}

fn mayhem_line(is_mayhem: Option<bool>) -> Option<&'static str> {
    match is_mayhem {
        Some(false) => None,
        Some(true) => Some("Mayhem token: its price may not be the one you would get."),
        None => Some("It may be a mayhem token: its price may not be the one you would get."),
    }
}

/// Fees of the trading platform included: they cannot be told from the price.
fn payment(paid: &Payment) -> String {
    let sol: Option<String> = paid
        .lamports
        .map(|amount| format!("{} SOL", decimal(amount, LAMPORTS_PER_SOL)));
    let dollars: Option<String> = paid
        .stable_units
        .map(|amount| format!("{} USDC or USDT", decimal(amount, UNITS_PER_DOLLAR)));
    let parts: Vec<String> = sol.into_iter().chain(dollars).collect();
    parts.join(" and ")
}

/// `1_500_000_000` lamports → `1.5`. Exact: no float. `per_unit` is a power of ten.
fn decimal(amount: u64, per_unit: u64) -> String {
    let digits: usize = usize::try_from(per_unit.ilog10()).unwrap_or_default();
    let text = format!("{}.{:0digits$}", amount / per_unit, amount % per_unit);
    text.trim_end_matches('0').trim_end_matches('.').to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn amounts_are_exact_and_short() {
        for (lamports, text) in [
            (0, "0"),
            (1, "0.000000001"),
            (100_000_000, "0.1"),
            (1_500_000_000, "1.5"),
            (10_000_000_000, "10"),
            (u64::MAX, "18446744073.709551615"),
        ] {
            assert_eq!(decimal(lamports, LAMPORTS_PER_SOL), text);
        }
    }

    #[test]
    fn a_purchase_says_who_what_and_how_much() {
        let paid = |lamports, stable_units| Payment {
            lamports,
            stable_units,
        };
        let alert = Alert::wallet_bought("W", "M", &paid(Some(250_000_000), None), "sig", 7);
        assert_eq!(alert.at, 7);
        assert_eq!(
            alert.text,
            "A watched wallet bought a token\nWallet: W\nToken: M\nPaid: 0.25 SOL\nhttps://solscan.io/tx/sig"
        );
        assert_eq!(payment(&paid(None, Some(12_340_000))), "12.34 USDC or USDT");
        assert_eq!(
            payment(&paid(Some(1_000_000_000), Some(5_000_000))),
            "1 SOL and 5 USDC or USDT"
        );
    }
}
