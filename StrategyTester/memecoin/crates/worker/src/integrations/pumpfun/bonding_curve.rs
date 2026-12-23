//! Decoding of a Pump.fun `BondingCurve` account (program `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`).
//!
//! Layout from the official IDL (`pump-fun/pump-public-docs`, `idl/pump.json`), checked on a live
//! account on 2026-12-17 (206 bytes, see the fixture in the tests). Only the fields we need are read:
//!
//! ```text
//!  offset  size  field                     use
//!   0       8    discriminator             must equal DISCRIMINATOR
//!   8       8    virtual_token_reserves    CurveState.virtual_token_reserves
//!  16       8    virtual_quote_reserves    CurveState.virtual_sol_reserves   (mapped by NAME:
//!  24       8    real_token_reserves       CurveState.real_token_reserves     the on-chain order is
//!  32       8    real_quote_reserves       CurveState.real_sol_reserves       token first, quote second)
//!  40       8    token_total_supply        ignored
//!  48       1    complete                  CurveState.complete (0 or 1, anything else is refused)
//!  49      32    creator                   ignored
//!  81       2    is_mayhem_mode, is_cashback_coin   ignored
//!  83      32    quote_mint                all zeros on a live SOL curve, the USDC mint on a live
//!                                            USDC curve (both captured 2026-12-17, see the tests)
//! 115      91    fee and post-completion fields     ignored; extra trailing bytes are accepted
//! ```
//!
//! Every read goes through `slice::get`: hostile bytes give an error, never a panic.

use memecoin_core::CurveState;
use thiserror::Error;

/// The Pump.fun program, owner of every bonding-curve account (base58, as RPC frames give it).
pub const PUMP_PROGRAM_ID: &str = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";

/// Anchor discriminator of `BondingCurve` (first 8 bytes of sha256("account:BondingCurve")).
pub const DISCRIMINATOR: [u8; 8] = [23, 183, 248, 55, 96, 216, 172, 96];

const VIRTUAL_TOKEN_OFFSET: usize = 8;
const VIRTUAL_QUOTE_OFFSET: usize = 16;
const REAL_TOKEN_OFFSET: usize = 24;
const REAL_QUOTE_OFFSET: usize = 32;
const COMPLETE_OFFSET: usize = 48;
const QUOTE_MINT_OFFSET: usize = 83;
const PUBKEY_LEN: usize = 32;
/// Shortest account we can read: the end of `quote_mint`.
pub const MIN_ACCOUNT_LEN: usize = QUOTE_MINT_OFFSET + PUBKEY_LEN;

/// The wrapped SOL mint `So11111111111111111111111111111111111111112`, base58-decoded.
const WRAPPED_SOL_MINT: [u8; PUBKEY_LEN] = [
    6, 155, 136, 87, 254, 171, 129, 132, 251, 104, 127, 99, 70, 24, 192, 53, 218, 196, 57, 220, 26,
    235, 59, 85, 152, 160, 240, 0, 0, 0, 0, 1,
];
/// A SOL-quoted curve stores the default (all-zero) pubkey: seen on a live account, 2026-12-17.
const DEFAULT_PUBKEY: [u8; PUBKEY_LEN] = [0; PUBKEY_LEN];

/// A decoded account. Only a SOL-quoted curve yields a [`CurveState`]: its `*_sol_reserves` are
/// lamports. A curve quoted in anything else (USDC since 2026-05-21) holds other units in those
/// fields, so it carries no state at all — the type makes it impossible to price it as SOL.
/// The tracker counts and ignores `OtherQuote` (ADR-018).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DecodedCurve {
    Sol(CurveState),
    OtherQuote,
}

/// Why account bytes could not be decoded.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum DecodeError {
    #[error("bonding-curve account too short: {len} bytes, at least {need} needed")]
    TooShort { len: usize, need: usize },
    #[error("not a bonding-curve account: wrong discriminator")]
    BadDiscriminator,
    #[error("invalid flag: {0} (expected 0 or 1)")]
    BadFlag(u8),
}

/// Decodes the bytes of a `BondingCurve` account. Pure; trailing bytes after the known layout are
/// accepted, since the program appends fields over time.
pub fn decode_bonding_curve(data: &[u8]) -> Result<DecodedCurve, DecodeError> {
    if data.len() < MIN_ACCOUNT_LEN {
        return Err(DecodeError::TooShort {
            len: data.len(),
            need: MIN_ACCOUNT_LEN,
        });
    }
    if !data.starts_with(&DISCRIMINATOR) {
        return Err(DecodeError::BadDiscriminator);
    }
    if !is_sol_quote(read_pubkey(data, QUOTE_MINT_OFFSET)?) {
        return Ok(DecodedCurve::OtherQuote);
    }
    // The length check above makes every read below in range; their `TooShort` is a safety net.
    let state = CurveState {
        virtual_sol_reserves: read_u64(data, VIRTUAL_QUOTE_OFFSET)?,
        virtual_token_reserves: read_u64(data, VIRTUAL_TOKEN_OFFSET)?,
        real_sol_reserves: read_u64(data, REAL_QUOTE_OFFSET)?,
        real_token_reserves: read_u64(data, REAL_TOKEN_OFFSET)?,
        complete: read_bool(data, COMPLETE_OFFSET)?,
    };
    Ok(DecodedCurve::Sol(state))
}

/// `true` for the two ways a SOL-quoted curve can name its quote; anything else is not SOL
/// (the safe side: an unknown quote is ignored, never priced as SOL).
pub(super) fn is_sol_quote(mint: [u8; PUBKEY_LEN]) -> bool {
    mint == DEFAULT_PUBKEY || mint == WRAPPED_SOL_MINT
}

pub(super) fn read_u64(data: &[u8], offset: usize) -> Result<u64, DecodeError> {
    read_array::<8>(data, offset).map(u64::from_le_bytes)
}

pub(super) fn read_bool(data: &[u8], offset: usize) -> Result<bool, DecodeError> {
    match read_array::<1>(data, offset)? {
        [0] => Ok(false),
        [1] => Ok(true),
        [other] => Err(DecodeError::BadFlag(other)),
    }
}

pub(super) fn read_pubkey(data: &[u8], offset: usize) -> Result<[u8; PUBKEY_LEN], DecodeError> {
    read_array::<PUBKEY_LEN>(data, offset)
}

/// `N` bytes at `offset`, or `TooShort` — never an out-of-bounds panic.
pub(super) fn read_array<const N: usize>(
    data: &[u8],
    offset: usize,
) -> Result<[u8; N], DecodeError> {
    offset
        .checked_add(N)
        .and_then(|end| data.get(offset..end))
        .and_then(|bytes| bytes.try_into().ok())
        .ok_or(DecodeError::TooShort {
            len: data.len(),
            need: offset.saturating_add(N),
        })
}

#[cfg(test)]
#[path = "bonding_curve_tests.rs"]
mod tests;
