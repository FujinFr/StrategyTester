use super::*;

const MEME: &str = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJospump";
const OTHER: &str = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const USDC: &str = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT: &str = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const WSOL: &str = "So11111111111111111111111111111111111111112";
const FEE: u64 = 5_000;

/// The wallet pays the fee; `sol` leaves it out.
fn changes(sol: i128, tokens: &[(&str, i128)]) -> WalletChanges {
    WalletChanges {
        is_fee_payer: true,
        fee_lamports: FEE,
        sol_lamports: sol - i128::from(FEE),
        tokens: tokens
            .iter()
            .map(|(mint, amount)| TokenChange {
                mint: (*mint).to_owned(),
                amount: *amount,
            })
            .collect(),
    }
}

fn buy(amount: u64, lamports: Option<u64>, stable_units: Option<u64>) -> WalletAction {
    WalletAction::Buy {
        mint: MEME.to_owned(),
        amount,
        paid: Payment {
            lamports,
            stable_units,
        },
    }
}

fn unclassified(mint: Option<&str>, doubt: Doubt) -> WalletAction {
    WalletAction::Unclassified {
        mint: mint.map(str::to_owned),
        doubt,
    }
}

#[test]
fn one_token_against_sol_is_a_buy_priced_without_the_fee() {
    let action = classify(&changes(-100_000_000, &[(MEME, 42)]));
    assert_eq!(action, buy(42, Some(100_000_000), None));
}

#[test]
fn one_token_against_a_stablecoin_is_a_buy() {
    for stable in [USDC, USDT] {
        // the SOL given is only the rent of an account
        let action = classify(&changes(-2_039_280, &[(stable, -7_000_000), (MEME, 42)]));
        assert_eq!(action, buy(42, None, Some(7_000_000)), "{stable}");
    }
    let split = classify(&changes(0, &[(USDC, -1), (USDT, -2), (MEME, 42)]));
    assert_eq!(split, buy(42, None, Some(3)));
}

#[test]
fn wrapped_sol_is_already_in_the_sol_of_the_wallet() {
    let action = classify(&changes(-10_000_000, &[(WSOL, -10_000_000), (MEME, 42)]));
    assert_eq!(action, buy(42, Some(10_000_000), None));
}

#[test]
fn the_accounts_of_the_same_token_are_added_up() {
    let moved = classify(&changes(-10_000_000, &[(MEME, 50), (MEME, -50)]));
    assert_eq!(moved, WalletAction::NotABuy);
    let action = classify(&changes(-10_000_000, &[(MEME, 50), (MEME, -8)]));
    assert_eq!(action, buy(42, Some(10_000_000), None));
}

#[test]
fn a_sale_a_gift_and_a_transfer_are_not_purchases() {
    for (sol, tokens) in [
        (90_000_000, vec![(MEME, -42)]),        // sale
        (0, vec![(MEME, 42)]),                  // gift
        (0, vec![(MEME, 42), (OTHER, 1)]),      // several gifts
        (90_000_000, vec![(MEME, 42)]),         // a token and SOL
        (-90_000_000, vec![]),                  // SOL sent
        (-90_000_000, vec![(USDC, 9_000_000)]), // stablecoin bought
        (0, vec![(MEME, 0)]),
    ] {
        let action = classify(&changes(sol, &tokens));
        assert_eq!(action, WalletAction::NotABuy, "{sol} {tokens:?}");
    }
}

#[test]
fn what_could_be_something_else_is_never_a_purchase() {
    let paid = -100_000_000;
    let several = classify(&changes(paid, &[(MEME, 42), (OTHER, 1)]));
    assert_eq!(several, unclassified(None, Doubt::SeveralTokensGained));
    for sol in [paid, 0] {
        let swapped = classify(&changes(sol, &[(MEME, 42), (OTHER, -1)]));
        assert_eq!(swapped, unclassified(Some(MEME), Doubt::TokenGiven));
    }
    let relayed = WalletChanges {
        is_fee_payer: false,
        ..changes(paid, &[(MEME, 42)])
    };
    assert_eq!(
        classify(&relayed),
        unclassified(Some(MEME), Doubt::NotFeePayer)
    );
}

#[test]
fn sol_that_can_be_rent_is_not_a_price() {
    let limit = i128::from(MIN_PAID_LAMPORTS);
    let below = classify(&changes(1 - limit, &[(MEME, 42)]));
    let doubt = Doubt::PaidTooLittle {
        lamports: MIN_PAID_LAMPORTS - 1,
    };
    assert_eq!(below, unclassified(Some(MEME), doubt));
    let at = classify(&changes(-limit, &[(MEME, 42)]));
    assert_eq!(at, buy(42, Some(MIN_PAID_LAMPORTS), None));
}

#[test]
fn impossible_amounts_are_refused_without_overflow() {
    for (sol, tokens) in [
        (-100_000_000, vec![(MEME, i128::MAX), (MEME, i128::MAX)]),
        (-(1_i128 << 70), vec![(MEME, 42)]),
        (0, vec![(MEME, 42), (USDC, i128::MIN), (USDC, i128::MIN)]),
    ] {
        let action = classify(&changes(sol, &tokens));
        assert_eq!(
            action,
            unclassified(Some(MEME), Doubt::AmountTooLarge),
            "{tokens:?}"
        );
    }
}

#[test]
fn a_doubt_is_a_french_sentence() {
    let doubt = Doubt::PaidTooLittle {
        lamports: 2_039_280,
    };
    assert_eq!(
        doubt.to_string(),
        "0,002039 SOL donnés : trop peu pour distinguer un prix de frais de compte"
    );
}
