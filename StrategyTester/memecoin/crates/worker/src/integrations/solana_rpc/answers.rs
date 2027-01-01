//! The JSON-RPC answers, read by pure functions.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use memecoin_core::{Authorities, CurveState};
use serde::Deserialize;
use serde::de::DeserializeOwned;

use super::RpcFailure;
use crate::integrations::pumpfun::{
    DecodedCurve, LoggedTrades, PUMP_PROGRAM_ID, TradeEvent, decode_bonding_curve, trades_in_logs,
};
use crate::utils::text::snippet;

/// The two token programs; Pump.fun uses the second one since 2025.
const TOKEN_PROGRAMS: [&str; 2] = [
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
];
/// Length of an SPL mint. Token-2022 keeps this layout and adds its extensions after.
const MINT_LEN: usize = 82;
const SUPPLY_OFFSET: usize = 36;
const INITIALIZED_OFFSET: usize = 45;
const FREEZE_OPTION_OFFSET: usize = 46;

/// Where a transaction is in the chain. The derived order is the chain's.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Position {
    pub slot: u64,
    pub index: u64,
}

/// Some transactions of an address, oldest first.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Page {
    /// Every transaction of the page, with the Pump.fun trades it made (often none).
    pub transactions: Vec<(Position, Vec<TradeEvent>)>,
    /// Trades that could not be read.
    pub unreadable: u32,
    /// What to pass to get the following page; `None` after the last one.
    pub next: Option<String>,
}

/// What a mint says of its token.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MintAccount {
    pub supply: u64,
    pub authorities: Authorities,
}

pub fn parse_page(body: &str) -> Result<Page, RpcFailure> {
    let answer: PageAnswer = result(body)?;
    let mut page = Page {
        next: answer.pagination_token,
        ..Page::default()
    };
    for transaction in answer.data {
        let position = Position {
            slot: transaction.slot,
            index: transaction.transaction_index,
        };
        let meta: Meta = transaction
            .meta
            .ok_or(RpcFailure::Shape("a transaction without its meta"))?;
        // asked for successful ones only: what a failed one logged never happened
        let found: LoggedTrades = if meta.err.is_some() {
            LoggedTrades::default()
        } else {
            trades_in_logs(&meta.log_messages.unwrap_or_default(), position.slot)
        };
        page.unreadable += found.unreadable;
        page.transactions.push((position, found.trades));
    }
    Ok(page)
}

pub fn parse_mint(body: &str) -> Result<MintAccount, RpcFailure> {
    let answer: AccountAnswer = result(body)?;
    let account: Account = answer.value.ok_or(RpcFailure::Shape("no such mint"))?;
    if !TOKEN_PROGRAMS.contains(&account.owner.as_str()) {
        return Err(RpcFailure::Shape("the mint is not a token's"));
    }
    let data: Vec<u8> = STANDARD
        .decode(&account.data.0)
        .map_err(|_| RpcFailure::Shape("the mint is not base64"))?;
    mint_account(&data).ok_or(RpcFailure::Shape("the mint cannot be read"))
}

/// An answer of another length than asked cannot be matched to the curves: refused as a whole.
pub fn parse_curves(body: &str, asked: usize) -> Result<Vec<Option<CurveState>>, RpcFailure> {
    let answer: AccountsAnswer = result(body)?;
    if answer.value.len() != asked {
        return Err(RpcFailure::Shape("not one account per curve asked"));
    }
    Ok(answer
        .value
        .into_iter()
        .map(|account| account.and_then(|account| sol_curve(&account)))
        .collect())
}

fn sol_curve(account: &Account) -> Option<CurveState> {
    if account.owner != PUMP_PROGRAM_ID {
        return None;
    }
    let data: Vec<u8> = STANDARD.decode(&account.data.0).ok()?;
    match decode_bonding_curve(&data) {
        Ok(DecodedCurve::Sol(state)) => Some(state),
        Ok(DecodedCurve::OtherQuote) | Err(_) => None,
    }
}

/// ```text
///  0 mint authority (option 4 + key 32) · 36 supply (8) · 44 decimals · 45 initialized
///  46 freeze authority (option 4 + key 32) · 82 end
/// ```
fn mint_account(data: &[u8]) -> Option<MintAccount> {
    if data.len() < MINT_LEN || data[INITIALIZED_OFFSET] != 1 {
        return None;
    }
    let supply: [u8; 8] = data
        .get(SUPPLY_OFFSET..SUPPLY_OFFSET + 8)?
        .try_into()
        .ok()?;
    Some(MintAccount {
        supply: u64::from_le_bytes(supply),
        authorities: Authorities {
            mint_active: is_some(data, 0)?,
            freeze_active: is_some(data, FREEZE_OPTION_OFFSET)?,
        },
    })
}

/// The option before a key: 0 or 1 on 4 bytes, anything else is not a mint.
fn is_some(data: &[u8], offset: usize) -> Option<bool> {
    match data.get(offset..offset + 4)? {
        [0, 0, 0, 0] => Some(false),
        [1, 0, 0, 0] => Some(true),
        _ => None,
    }
}

fn result<T: DeserializeOwned>(body: &str) -> Result<T, RpcFailure> {
    let answer: Answer<T> =
        serde_json::from_str(body).map_err(|_| RpcFailure::Shape("not the expected JSON"))?;
    match answer {
        Answer {
            error: Some(error), ..
        } => Err(RpcFailure::Refused {
            code: error.code,
            message: snippet(&error.message),
        }),
        Answer {
            result: Some(result),
            ..
        } => Ok(result),
        _ => Err(RpcFailure::Shape("neither a result nor an error")),
    }
}

#[derive(Deserialize)]
struct Answer<T> {
    result: Option<T>,
    error: Option<Refusal>,
}

#[derive(Deserialize)]
struct Refusal {
    code: i64,
    #[serde(default)]
    message: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PageAnswer {
    data: Vec<Transaction>,
    pagination_token: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Transaction {
    slot: u64,
    transaction_index: u64,
    meta: Option<Meta>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Meta {
    err: Option<serde_json::Value>,
    log_messages: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct AccountAnswer {
    value: Option<Account>,
}

#[derive(Deserialize)]
struct AccountsAnswer {
    value: Vec<Option<Account>>,
}

#[derive(Deserialize)]
struct Account {
    owner: String,
    /// The bytes, then the name of their encoding.
    data: (String, String),
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::integrations::pumpfun::DISCRIMINATOR;

    const TOKEN_2022: &str = TOKEN_PROGRAMS[1];

    fn mint_answer(owner: &str, data: &[u8]) -> String {
        let data = STANDARD.encode(data);
        json!({ "jsonrpc": "2.0", "id": 1, "result": { "context": { "slot": 1 },
            "value": { "owner": owner, "data": [data, "base64"], "lamports": 1 } } })
        .to_string()
    }

    fn mint_bytes(mint_option: u8, freeze_option: u8) -> Vec<u8> {
        let mut data = vec![0_u8; 200];
        data[0] = mint_option;
        data[36..44].copy_from_slice(&1_000_000_000_000_000_u64.to_le_bytes());
        data[INITIALIZED_OFFSET] = 1;
        data[FREEZE_OPTION_OFFSET] = freeze_option;
        data
    }

    #[test]
    fn a_mint_gives_its_supply_and_its_authorities() {
        for (mint, freeze) in [(0, 0), (1, 0), (0, 1)] {
            let found = parse_mint(&mint_answer(TOKEN_2022, &mint_bytes(mint, freeze))).unwrap();
            assert_eq!(found.supply, 1_000_000_000_000_000);
            assert_eq!(found.authorities.mint_active, mint == 1);
            assert_eq!(found.authorities.freeze_active, freeze == 1);
        }
    }

    #[test]
    fn what_is_not_a_mint_is_refused() {
        let good = mint_bytes(0, 0);
        assert!(parse_mint(&mint_answer("11111111111111111111111111111111", &good)).is_err());
        assert!(parse_mint(&mint_answer(TOKEN_2022, &good[..81])).is_err());
        assert!(parse_mint(&mint_answer(TOKEN_2022, &mint_bytes(2, 0))).is_err());
        assert!(parse_mint(&mint_answer(TOKEN_2022, &[0; 82])).is_err());
        assert!(parse_mint(r#"{"result":{"value":null}}"#).is_err());
    }

    #[test]
    fn curves_keep_the_order_asked_and_what_is_not_one_is_none() {
        let mut data = vec![0_u8; 206];
        data[..8].copy_from_slice(&DISCRIMINATOR);
        data[8..16].copy_from_slice(&7_u64.to_le_bytes());
        data[16..24].copy_from_slice(&9_u64.to_le_bytes());
        let account = |owner: &str, data: &[u8]| json!({ "owner": owner, "data": [STANDARD.encode(data), "base64"] });
        let body = json!({ "result": { "context": { "slot": 1 }, "value": [
            null,
            account(PUMP_PROGRAM_ID, &data),
            account(TOKEN_2022, &data),
            account(PUMP_PROGRAM_ID, &data[..50]),
        ] } })
        .to_string();
        let curves = parse_curves(&body, 4).unwrap();
        let state = curves[1].unwrap();
        assert_eq!(
            (state.virtual_token_reserves, state.virtual_sol_reserves),
            (7, 9)
        );
        assert_eq!([curves[0], curves[2], curves[3]], [None; 3]);
        assert!(parse_curves(&body, 3).is_err(), "cannot be matched");
    }

    #[test]
    fn a_page_keeps_the_position_of_every_transaction() {
        let body = json!({ "result": { "paginationToken": "9:4", "data": [
            { "slot": 9, "transactionIndex": 2, "meta": { "err": null, "logMessages": ["Program x success"] } },
            { "slot": 9, "transactionIndex": 4, "meta": { "err": null, "logMessages": null } },
        ] } });
        let page = parse_page(&body.to_string()).unwrap();
        assert_eq!(page.next.as_deref(), Some("9:4"));
        let positions: Vec<(u64, u64)> = page
            .transactions
            .iter()
            .map(|(p, _)| (p.slot, p.index))
            .collect();
        assert_eq!(positions, [(9, 2), (9, 4)]);
    }

    #[test]
    fn a_refusal_gives_its_code() {
        let refused =
            r#"{"jsonrpc":"2.0","id":1,"error":{"code":-32601,"message":"Method\nnot found"}}"#;
        let error = parse_page(refused).unwrap_err().to_string();
        assert_eq!(error, "refused by the node: -32601 Methodnot found");
        for body in ["", "[]", "{}", r#"{"result":{"data":[{"slot":1}]}}"#] {
            assert!(parse_page(body).is_err(), "{body}");
        }
        let without_meta = r#"{"result":{"data":[{"slot":1,"transactionIndex":0,"meta":null}]}}"#;
        assert!(parse_page(without_meta).is_err());
    }
}
