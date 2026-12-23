//! Pump.fun's `TradeEvent`, read from the logs of a transaction.
//!
//! ```text
//!  "Program 6EF8… invoke [2]"        who is running: a stack of programs
//!  "Program data: <base64>"          the event, trusted only while Pump.fun itself is on top:
//!  "Program 6EF8… success"           any program of the transaction can log the same bytes
//! ```
//!
//! Layout from the official IDL (`idl/pump.json`), checked on 3 284 live events (2026-12-23). The first
//! 258 bytes are fixed; then come a text, five numbers, a list, and the quote mint:
//!
//! ```text
//!  offset size field            offset size field
//!     0    8   discriminator       57   32   user
//!     8   32   mint                89    8   timestamp
//!    40    8   sol_amount          97    8   virtual_sol_reserves (ignored)
//!    48    8   token_amount       105    8   virtual_token_reserves
//!    56    1   is_buy             113  145   ignored
//!                                 258    4   length of `ix_name`, then its text
//! ```

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use memecoin_core::{Side, Trade, Wallet};
use solana_address::Address;

use super::PUMP_PROGRAM_ID;
use super::bonding_curve::{
    DecodeError, is_sol_quote, read_array, read_bool, read_pubkey, read_u64,
};

/// First 8 bytes of sha256("event:TradeEvent").
const DISCRIMINATOR: [u8; 8] = [189, 219, 127, 211, 78, 230, 97, 238];

const MINT_OFFSET: usize = 8;
const SOL_AMOUNT_OFFSET: usize = 40;
const TOKEN_AMOUNT_OFFSET: usize = 48;
const IS_BUY_OFFSET: usize = 56;
const USER_OFFSET: usize = 57;
const TIMESTAMP_OFFSET: usize = 89;
const VIRTUAL_TOKEN_OFFSET: usize = 105;
const IX_NAME_OFFSET: usize = 258;
/// `mayhem_mode` (1 byte), then two rates and two amounts, between `ix_name` and `shareholders`.
const BEFORE_SHAREHOLDERS: usize = 1 + 4 * 8;
/// An address and a share on 2 bytes.
const SHAREHOLDER_LEN: usize = 34;

/// A trade and the token it is about: one transaction can trade several.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TradeEvent {
    /// Base58 address of the mint.
    pub mint: String,
    pub trade: Trade,
}

/// The trades of one transaction, in the order they were made.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LoggedTrades {
    pub trades: Vec<TradeEvent>,
    /// Trade events that could not be read: the layout may have changed. The trades of a curve quoted
    /// in something else than SOL are left out without being counted here.
    pub unreadable: u32,
}

/// Reads the logs of a transaction. One failed program undoes the whole transaction, so what it logged
/// before never happened; the caller still leaves out the transactions the chain reports as failed, for
/// the logs may be cut before the failure. The chain cuts long logs: a trade lost that way shows up later as a gap in the reserves.
pub fn trades_in_logs<S: AsRef<str>>(logs: &[S], slot: u64) -> LoggedTrades {
    let mut found = LoggedTrades::default();
    let mut running: Vec<&str> = Vec::new();
    for line in logs {
        match read_line(line.as_ref()) {
            Line::Starts(program) => running.push(program),
            Line::Ends => drop(running.pop()),
            Line::Fails => return LoggedTrades::default(),
            Line::Data(payload) if running.last() == Some(&PUMP_PROGRAM_ID) => {
                match trade_in(payload, slot) {
                    Ok(trade) => found.trades.extend(trade),
                    Err(Unreadable) => found.unreadable += 1,
                }
            }
            Line::Data(_) | Line::Other => {}
        }
    }
    found
}

enum Line<'a> {
    Starts(&'a str),
    Ends,
    Fails,
    Data(&'a str),
    Other,
}

/// The runtime writes these lines itself; what a program logs starts with `Program log: `, so it can
/// imitate none of them.
fn read_line(line: &str) -> Line<'_> {
    let Some(rest) = line.strip_prefix("Program ") else {
        return Line::Other;
    };
    if let Some(payload) = rest.strip_prefix("data: ") {
        return Line::Data(payload);
    }
    let Some((program, event)) = rest.split_once(' ') else {
        return Line::Other;
    };
    match event {
        _ if program.ends_with(':') => Line::Other, // `log:`, `return:`
        "success" => Line::Ends,
        _ if event.starts_with("failed") => Line::Fails,
        _ if event.starts_with("invoke [") => Line::Starts(program),
        _ => Line::Other,
    }
}

/// `None`: another event of the program, or a trade that is not paid in SOL.
fn trade_in(payload: &str, slot: u64) -> Result<Option<TradeEvent>, Unreadable> {
    let data: Vec<u8> = STANDARD.decode(payload).map_err(|_| Unreadable)?;
    if !data.starts_with(&DISCRIMINATOR) {
        return Ok(None);
    }
    if !is_sol_quote(quote_mint(&data)?) {
        return Ok(None);
    }
    let mint: Wallet = read_pubkey(&data, MINT_OFFSET)?;
    let timestamp = i64::from_le_bytes(read_array(&data, TIMESTAMP_OFFSET)?);
    let is_buy: bool = read_bool(&data, IS_BUY_OFFSET)?;
    let trade = Trade {
        slot,
        at: u64::try_from(timestamp).map_err(|_| Unreadable)?,
        wallet: read_pubkey(&data, USER_OFFSET)?,
        side: if is_buy { Side::Buy } else { Side::Sell },
        sol_lamports: read_u64(&data, SOL_AMOUNT_OFFSET)?,
        tokens: read_u64(&data, TOKEN_AMOUNT_OFFSET)?,
        token_reserves_after: read_u64(&data, VIRTUAL_TOKEN_OFFSET)?,
    };
    Ok(Some(TradeEvent {
        mint: Address::from(mint).to_string(),
        trade,
    }))
}

/// `quote_mint` comes after a text and a list, whose lengths the event gives.
fn quote_mint(data: &[u8]) -> Result<Wallet, DecodeError> {
    let after_name: usize = after_list(data, IX_NAME_OFFSET, 1)?;
    let shareholders: usize = after_name.saturating_add(BEFORE_SHAREHOLDERS);
    read_pubkey(data, after_list(data, shareholders, SHAREHOLDER_LEN)?)
}

/// The offset after a list written as its length (4 bytes) then its items. A length that lies leads
/// past the end, where the next read fails.
fn after_list(data: &[u8], offset: usize, item_len: usize) -> Result<usize, DecodeError> {
    let count = u32::from_le_bytes(read_array(data, offset)?) as usize;
    Ok(count
        .saturating_mul(item_len)
        .saturating_add(offset)
        .saturating_add(4))
}

/// Only counted: the caller has nothing to do with the reason.
struct Unreadable;

impl From<DecodeError> for Unreadable {
    fn from(_: DecodeError) -> Self {
        Self
    }
}

#[cfg(test)]
#[path = "trade_event_tests.rs"]
mod tests;
