//! Cross-check of our curve against the official Pump.fun SDK (`pump-rust-client`, dev-dependency).
//!
//! The SDK is the *oracle*: its quote functions are fed the same reserves and the same fee rates
//! as ours, and both must return the same numbers. It runs offline (no RPC feature enabled).
//! Reminder: the SDK mirrors the on-chain program but the program's source is not public, so this
//! proves "same as the SDK", not "same as the chain".

// The SDK keeps its IDL account structs private (only the `Default` wrappers are public), so a struct
// literal cannot be written: setting fields after `default()` is the only way to build a fixture.
#![allow(clippy::field_reassign_with_default)]

use memecoin_core::CoreError;
use memecoin_core::curve::{CurveState, FeeBps, TOKEN_TOTAL_SUPPLY};
use pump_rust_client::math::TransferFee;
use pump_rust_client::math::bonding_curve::{
    buy_token_amount_from_sol_amount, sell_quote, sell_sol_amount_from_token_amount,
};
use pump_rust_client::pump::types::{FeeTier, Fees};
use pump_rust_client::state::{BondingCurve, FeeConfig, Global};

/// Builds the SDK's account types from our state. The SDK wraps the IDL structs in
/// `AccountWrapper`, which `Deref`s to them, so fields can be set directly.
fn sdk_accounts(
    state: &CurveState,
    protocol: u64,
    creator: u64,
) -> (Global, FeeConfig, BondingCurve) {
    let fees = Fees {
        lp_fee_bps: 0,
        protocol_fee_bps: protocol,
        creator_fee_bps: creator,
    };
    let mut fee_config = FeeConfig::default();
    fee_config.flat_fees = fees;
    fee_config.fee_tiers = vec![FeeTier {
        market_cap_lamports_threshold: 0,
        fees,
    }];

    let mut curve = BondingCurve::default();
    curve.virtual_quote_reserves = state.virtual_sol_reserves;
    curve.virtual_token_reserves = state.virtual_token_reserves;
    curve.real_quote_reserves = state.real_sol_reserves;
    curve.real_token_reserves = state.real_token_reserves;
    curve.token_total_supply = TOKEN_TOTAL_SUPPLY;
    curve.complete = state.complete;
    // A non-default creator, otherwise the SDK charges no creator fee.
    curve.creator = pump_rust_client::pump::ID;
    curve.quote_mint = pump_rust_client::constants::NATIVE_MINT;

    (Global::default(), fee_config, curve)
}

/// A few mid-life curves: fresh, after a 10 SOL buy, after a 60 SOL buy.
fn states() -> Vec<CurveState> {
    let fees = FeeBps::new(100, 50).unwrap();
    let mut out = vec![CurveState::INITIAL];
    for sol in [10_000_000_000_u64, 60_000_000_000] {
        let state = CurveState::INITIAL;
        out.push(state.buy(sol, fees).unwrap().1);
    }
    out
}

#[test]
fn buy_matches_the_sdk() {
    let mut compared = 0; // guards against a test that silently compares nothing
    for (protocol, creator) in [(100, 50), (95, 30), (5, 0), (0, 0)] {
        let fees = FeeBps::new(protocol, creator).unwrap();
        for state in states() {
            let (global, fee_config, curve) = sdk_accounts(&state, protocol, creator);
            let amounts =
                (1..=3_000_u64).chain([12_345_678, 500_000_000, 1_000_000_000, 7_777_777_777]);
            for sol_in in amounts {
                let ours = state.buy_quote(sol_in, fees);
                let sdk = buy_token_amount_from_sol_amount(
                    &global,
                    &fee_config,
                    &curve,
                    0,
                    TransferFee::NONE,
                    sol_in,
                );
                // The SDK answers `Ok((0, 0))` for "nothing can be bought"; we answer `Err`.
                let sdk = sdk.ok().filter(|(tokens, _)| *tokens > 0);
                assert_eq!(
                    ours.is_ok(),
                    sdk.is_some(),
                    "accept/refuse mismatch, sol_in={sol_in} fees={protocol}/{creator}"
                );
                if let (Ok(ours), Some((tokens, debit))) = (ours, sdk) {
                    compared += 1;
                    assert_eq!(
                        ours.tokens_out, tokens,
                        "tokens, sol_in={sol_in} fees={protocol}/{creator}"
                    );
                    let spent = ours.net_sol + ours.protocol_fee + ours.creator_fee;
                    assert_eq!(
                        spent, debit,
                        "debit, sol_in={sol_in} fees={protocol}/{creator}"
                    );
                }
            }
        }
    }
    // 4 fee rates × 3 curves × 3 004 amounts = 36 048 cases; most are accepted and compared.
    assert!(compared >= 10_000, "only {compared} cases compared");
}

#[test]
fn sell_matches_the_sdk() {
    let mut compared = 0;
    let mut stricter = 0; // refusals that are ours alone: see `we_are_deliberately_stricter_than_the_sdk`
    for (protocol, creator) in [(100, 50), (95, 30), (0, 0)] {
        let fees = FeeBps::new(protocol, creator).unwrap();
        let mut curves: Vec<CurveState> = states().into_iter().skip(1).collect();
        // A curve poor in real SOL: sales above its 1 000 lamports hit the reserve limit.
        curves.push(CurveState {
            real_sol_reserves: 1_000,
            ..curves[0]
        });
        for state in curves {
            let (global, fee_config, curve) = sdk_accounts(&state, protocol, creator);
            // Tiny sales (the `AmountTooSmall` frontier), a window around the point where the fees
            // stop eating the output, then big sales.
            let amounts = (1..=5_000_u64).chain((30_000..=200_000).step_by(7)).chain([
                1_000_000,
                123_456_789_012,
                5_000_000_000_000,
            ]);
            for tokens_in in amounts {
                let ours = state.sell_quote(tokens_in, fees);
                let sdk = sell_sol_amount_from_token_amount(
                    &global,
                    &fee_config,
                    &curve,
                    0,
                    TransferFee::NONE,
                    tokens_in,
                );
                let sdk = sdk.ok().filter(|sol| *sol > 0);
                if ours == Err(CoreError::ExceedsRealReserves) {
                    // The SDK pays what the curve does not hold; we refuse (documented, frozen below).
                    assert!(sdk.is_some(), "refused by both would not be 'stricter'");
                    stricter += 1;
                    continue;
                }
                assert_eq!(
                    ours.is_ok(),
                    sdk.is_some(),
                    "accept/refuse mismatch, tokens_in={tokens_in} fees={protocol}/{creator}"
                );
                if let (Ok(ours), Some(sol)) = (ours, sdk) {
                    compared += 1;
                    let gross = sell_quote(
                        state.virtual_sol_reserves,
                        state.virtual_token_reserves,
                        tokens_in,
                    )
                    .unwrap();
                    assert_eq!(
                        u128::from(ours.gross_sol),
                        gross,
                        "gross, tokens_in={tokens_in}"
                    );
                    assert_eq!(
                        ours.net_sol, sol,
                        "tokens_in={tokens_in} fees={protocol}/{creator}"
                    );
                }
            }
        }
    }
    assert!(compared >= 20_000, "only {compared} sales compared");
    assert!(stricter > 0, "the reserve-limit frontier was never reached");
}

/// The two places where we refuse and the SDK answers, frozen so they stay a decision:
/// - sale: gross output above `real_sol_reserves` (the SDK does not check it);
/// - buy: budget above what the curve still holds (the program fills partially; we do not guess).
#[test]
fn we_are_deliberately_stricter_than_the_sdk() {
    // Sale: a curve holding 1 000 lamports of real SOL, asked for far more.
    let poor = CurveState {
        real_sol_reserves: 1_000,
        ..states()[1]
    };
    let tokens_in = 5_000_000_000_000;
    assert_eq!(
        poor.sell_quote(tokens_in, FeeBps::ZERO),
        Err(CoreError::ExceedsRealReserves)
    );
    let (global, fee_config, curve) = sdk_accounts(&poor, 0, 0);
    let sdk = sell_sol_amount_from_token_amount(
        &global,
        &fee_config,
        &curve,
        0,
        TransferFee::NONE,
        tokens_in,
    );
    assert!(matches!(sdk, Ok(sol) if sol > 1_000), "{sdk:?}");

    // Buy: one token left, 4 lamports. The SDK fills that 1 token and debits less than 4.
    let last_token = CurveState {
        real_token_reserves: 1,
        ..CurveState::INITIAL
    };
    assert_eq!(
        last_token.buy_quote(4, FeeBps::ZERO),
        Err(CoreError::ExceedsRealReserves)
    );
    let (global, fee_config, curve) = sdk_accounts(&last_token, 0, 0);
    let sdk =
        buy_token_amount_from_sol_amount(&global, &fee_config, &curve, 0, TransferFee::NONE, 4);
    assert!(matches!(sdk, Ok((1, debit)) if debit < 4), "{sdk:?}");
}
