use proptest::prelude::*;

use super::*;

/// Live `BondingCurve` account, fetched on 2026-12-17 with `getAccountInfo` (base64, `confirmed`,
/// slot 482594057) on curve `J4AxGMpnJMnAiVqcvRLTaQ4hZtB4Pceeqzp9NMFoavHX` of mint
/// `232H17U8Uf8R1k3HfrJHRcHDaz59YWnqujsPRvs9pump`, seconds after its creation. Owner
/// `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`, 206 bytes. Its PumpPortal create event said
/// `vSolInBondingCurve: 30.09876543099999` and `vTokensInBondingCurve: 1069479081.253152`.
const LIVE_SOL_CURVE_HEX: &str = "17b7f83760d8ac602099bb80afcc030077b60602070000002001a9341ece0200770ae305000000000080c6a47e8d030000a4d4f885a6537a202fa919c0bf01cc42ef5787c399bcaadcba2d08a3dd3891fc0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000ac23fc0600000000000000000000000000000000000000a9ccc31c00000000a4d4f885a6537a202fa919c0bf01cc42ef5787c399bcaadcba2d08a3dd3891fc";

/// Live USDC-quoted `BondingCurve` account, fetched on 2026-12-17 with `getAccountInfo` (base64,
/// `confirmed`, slot 482595080) on curve `17JDzHreSHWv6fXXqyyqobK3MCrxUoeX5FUGpXT9Ccr`, found by
/// `getProgramAccounts` with `memcmp` = the USDC mint `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
/// at offset 83 (9 927 such curves that day). Its virtual quote reserves are 4 292 000 002 USDC
/// base units: read as lamports they would be silently wrong.
const LIVE_USDC_CURVE_HEX: &str = "17b7f83760d8ac600010d847e3cf030002b9d2ff000000000078c5fb51d1020002000000000000000080c6a47e8d030000caaf636f63c94f86f8e94dfc7493804c72221fdf3c01dc0b8525297a99ac3bbe0000c6fa7af3bedbad3a3d65f36aabc97431b1bbe4c2d2f6e0e47ca60203452f5d61000000000000000000010c170000000000007c240000000000000000b9d2ff000000000000000000000000000000000000000023b69b1c0000000072412ec0aaa022f7d777bc0a5c85d52e6bcc21b2dc2476a558b432aab3ae3965";

fn hex(text: &str) -> Vec<u8> {
    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).unwrap())
        .collect()
}

fn live() -> Vec<u8> {
    hex(LIVE_SOL_CURVE_HEX)
}

/// Offset of `quote_mint` written as a literal on purpose: the tests must not trust the constant
/// they check (8 discriminator + 5 × 8 u64 + 1 bool + 32 creator + 2 bools = 83).
const IDL_QUOTE_MINT_OFFSET: usize = 83;

fn with_quote_mint(mint: &[u8]) -> Vec<u8> {
    let mut data = live();
    data[IDL_QUOTE_MINT_OFFSET..IDL_QUOTE_MINT_OFFSET + 32].copy_from_slice(mint);
    data
}

#[test]
fn the_live_account_decodes_to_the_reserves_of_its_create_event() {
    let data = live();
    assert_eq!(data.len(), 206);
    let decoded: DecodedCurve = decode_bonding_curve(&data).unwrap();
    assert_eq!(
        decoded,
        DecodedCurve::Sol(CurveState {
            virtual_sol_reserves: 30_098_765_431,
            virtual_token_reserves: 1_069_479_081_253_152,
            real_sol_reserves: 98_765_431,
            real_token_reserves: 789_579_081_253_152,
            complete: false,
        })
    );
}

#[test]
fn the_live_usdc_curve_gives_no_state() {
    let data = hex(LIVE_USDC_CURVE_HEX);
    assert_eq!(data.len(), 206);
    assert_eq!(decode_bonding_curve(&data), Ok(DecodedCurve::OtherQuote));
}

#[test]
fn any_unknown_quote_mint_gives_no_state() {
    assert_eq!(
        decode_bonding_curve(&with_quote_mint(&[9; 32])),
        Ok(DecodedCurve::OtherQuote)
    );
}

#[test]
fn the_wrapped_sol_mint_is_sol_too() {
    let decoded: DecodedCurve = decode_bonding_curve(&with_quote_mint(&WRAPPED_SOL_MINT)).unwrap();
    assert!(matches!(decoded, DecodedCurve::Sol(_)));
}

#[test]
fn the_flags_next_to_the_quote_mint_do_not_change_the_quote() {
    // `is_mayhem_mode` and `is_cashback_coin` sit right before `quote_mint` (offsets 81, 82).
    let mut data = live();
    data[81] = 1;
    data[82] = 1;
    assert!(matches!(
        decode_bonding_curve(&data),
        Ok(DecodedCurve::Sol(_))
    ));
}

#[test]
fn the_complete_flag_is_read() {
    let mut data = live();
    data[COMPLETE_OFFSET] = 1;
    assert!(matches!(
        decode_bonding_curve(&data),
        Ok(DecodedCurve::Sol(CurveState { complete: true, .. }))
    ));
}

#[test]
fn a_flag_other_than_zero_or_one_is_refused() {
    let mut data = live();
    data[COMPLETE_OFFSET] = 2;
    assert_eq!(
        decode_bonding_curve(&data),
        Err(DecodeError::BadCompleteFlag(2))
    );
}

#[test]
fn a_wrong_discriminator_is_refused() {
    let mut data = live();
    data[0] ^= 1;
    assert_eq!(
        decode_bonding_curve(&data),
        Err(DecodeError::BadDiscriminator)
    );
}

#[test]
fn an_account_cut_before_the_quote_mint_is_too_short() {
    let data = live();
    let cut = &data[..MIN_ACCOUNT_LEN - 1];
    assert_eq!(
        decode_bonding_curve(cut),
        Err(DecodeError::TooShort {
            len: MIN_ACCOUNT_LEN - 1,
            need: MIN_ACCOUNT_LEN
        })
    );
    assert!(decode_bonding_curve(&data[..MIN_ACCOUNT_LEN]).is_ok());
}

#[test]
fn trailing_bytes_are_accepted() {
    let mut data = live();
    data.extend_from_slice(&[0xAB; 64]);
    assert_eq!(decode_bonding_curve(&data), decode_bonding_curve(&live()));
}

#[test]
fn the_largest_reserves_are_read_exactly() {
    let mut data = live();
    data[VIRTUAL_QUOTE_OFFSET..VIRTUAL_QUOTE_OFFSET + 8].copy_from_slice(&u64::MAX.to_le_bytes());
    assert!(matches!(
        decode_bonding_curve(&data),
        Ok(DecodedCurve::Sol(CurveState {
            virtual_sol_reserves: u64::MAX,
            ..
        }))
    ));
}

proptest! {
    #[test]
    fn prop_random_bytes_never_panic(data in proptest::collection::vec(any::<u8>(), 0..300)) {
        let _ = decode_bonding_curve(&data);
    }

    #[test]
    fn prop_a_valid_account_with_any_tail_decodes(tail in proptest::collection::vec(any::<u8>(), 0..64)) {
        let mut data = live();
        data.extend_from_slice(&tail);
        prop_assert!(decode_bonding_curve(&data).is_ok());
    }
}
