//! The address of a token's bonding curve, computed from its mint.
//!
//! The curve is a program-derived address (seeds `"bonding-curve"` and the mint, official IDL), so nobody
//! has to be asked. PumpPortal's `bondingCurveKey` is not reliable: over 10 minutes of the live feed
//! (2026-12-23), 70 of 205 creations carried an address that is not the one of their curve.

use solana_address::Address;

use super::PUMP_PROGRAM_ID;

const PUMP_PROGRAM: Address = Address::from_str_const(PUMP_PROGRAM_ID);
const CURVE_SEED: &[u8] = b"bonding-curve";

/// `None` when `mint` is not an address.
pub fn curve_address(mint: &str) -> Option<String> {
    let mint: Address = mint.parse().ok()?;
    let (curve, _bump) =
        Address::try_find_program_address(&[CURVE_SEED, mint.as_ref()], &PUMP_PROGRAM)?;
    Some(curve.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Live tokens of 2026-12-23, both accounts read on chain: owned by Pump.fun, `BondingCurve` inside.
    #[test]
    fn finds_the_curve_of_live_tokens() {
        for (mint, curve) in [
            (
                "D1WUChr7t3Qi9CFnKK9KDwDTMdbZgj1KjrWtgk8kpump",
                "G7ntScGD6AFiPCjVfynq2kmZb7gkH5BVtqow89SFasui",
            ),
            // mayhem mode
            (
                "GVgZhRoQZ8R2dbQNLMj65iAZm5tPFqqj1k2NCPgqs92n",
                "FZEbc7wu94wB5xR6QwwfMnBf5nXgQP2kStnzGDggNxRY",
            ),
        ] {
            assert_eq!(curve_address(mint).as_deref(), Some(curve));
        }
    }

    #[test]
    fn a_text_that_is_no_address_has_no_curve() {
        for text in [
            "",
            "abc",
            "not-base58-0OIl",
            &"1".repeat(60),
            &"z".repeat(44),
        ] {
            assert_eq!(curve_address(text), None, "{text}");
        }
    }
}
