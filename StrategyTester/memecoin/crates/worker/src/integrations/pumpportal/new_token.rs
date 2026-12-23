//! A token-creation event from PumpPortal, and the pure function that reads it.
//!
//! What is known (sources in the PR report): the free `subscribeNewToken` stream sends JSON text
//! messages with `txType: "create"`, `mint`, `traderPublicKey` (the creator), `signature`,
//! `bondingCurveKey`, `initialBuy`, `vTokensInBondingCurve`, `vSolInBondingCurve`,
//! `marketCapSol`; `name` and `symbol` are needed by the `Token` entity.
//! **No timestamp field is known**, and the units of the numeric fields are not documented.
//!
//! So the parser is defensive on purpose: it requires only what the `tokens` collection stores
//! (`name` and `symbol` are cleaned, not refused, when hostile),
//! and it does NOT parse the numeric fields yet (a wrongly typed field must not make every message
//! fail). They come with the first curve snapshot, once a live capture has confirmed their units.
//! `bondingCurveKey` is read but optional: live events (2026-12-23) had it in 23 of
//! 27 Pump.fun creations; the 4 others also lacked `name`, `symbol` and `uri`, so they are refused
//! (`MissingField`). The other launchpads of the same stream (`pool: "bonk"`) do not send it.

use serde_json::{Map, Value};
use thiserror::Error;

use crate::integrations::ipfs::ipfs_cid;
use crate::utils::text::snippet;

/// Longest `name` / `symbol` accepted. On-chain they are far shorter; this only stops absurd input
/// (the text is written by token creators: untrusted).
const MAX_TEXT_CHARS: usize = 256;
/// A Solana address in base58 is 32 to 44 characters.
const ADDRESS_LEN: std::ops::RangeInclusive<usize> = 32..=44;
/// The base58 alphabet of Bitcoin/Solana: no `0`, `O`, `I`, `l`.
const BASE58: &str = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/// `pool` of the tokens launched on Pump.fun (live capture of 2026-12-17).
const PUMP_FUN_POOL: &str = "pump";

/// What the worker keeps from a creation event.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewTokenEvent {
    /// Base58 address of the token mint (the business key).
    pub mint: String,
    pub name: String,
    pub symbol: String,
    /// Base58 address of the creating wallet (`traderPublicKey` on the wire).
    pub creator: String,
    /// Base58 address of the Pump.fun bonding curve (`bondingCurveKey`), the account whose changes
    /// are followed. `None` when absent, unusable, or when the event names another `pool`: the
    /// token is stored all the same, only its curve is not followed.
    pub bonding_curve: Option<String>,
    /// IPFS identifier of the metadata JSON (`uri`), never the address itself: the creator chooses
    /// it, and the worker must not call a server a stranger chose. `None` when it holds none.
    pub metadata_cid: Option<String>,
}

/// Why a message was not turned into a token. None of these is fatal: the loop logs and moves on.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ParseError {
    #[error("not valid JSON: {0}")]
    Malformed(String),
    #[error("JSON but not an object: {0}")]
    NotAnObject(String),
    /// A message with no event type but a `message` text: the server talking (e.g. a subscription
    /// confirmation). Its exact shape is not documented, so it is recognised loosely.
    #[error("server notice: {0}")]
    Notice(String),
    /// A message with an `errors` field: the server refusing something.
    #[error("server error: {0}")]
    ServerError(String),
    #[error("not a token creation (txType = {0:?})")]
    NotACreation(Option<String>),
    #[error("missing or non-text field `{0}`")]
    MissingField(&'static str),
    #[error("invalid value for `{0}`")]
    InvalidField(&'static str),
}

/// Reads one websocket text message. Pure: no clock, no network, no logging.
pub fn parse_new_token(text: &str) -> Result<NewTokenEvent, ParseError> {
    let value: Value =
        serde_json::from_str(text).map_err(|e| ParseError::Malformed(e.to_string()))?;
    let Some(object) = value.as_object() else {
        return Err(ParseError::NotAnObject(snippet(text)));
    };

    let tx_type: Option<&str> = object.get("txType").and_then(Value::as_str);
    if tx_type.is_none() {
        if let Some(errors) = object.get("errors") {
            return Err(ParseError::ServerError(snippet(&errors.to_string())));
        }
        if let Some(message) = object.get("message").and_then(Value::as_str) {
            return Err(ParseError::Notice(snippet(&sanitize_text(message))));
        }
    }
    if tx_type != Some("create") {
        return Err(ParseError::NotACreation(tx_type.map(snippet)));
    }

    let text_field = |key: &'static str| -> Result<&str, ParseError> {
        object
            .get(key)
            .and_then(Value::as_str)
            .ok_or(ParseError::MissingField(key))
    };
    let mint = text_field("mint")?;
    let creator = text_field("traderPublicKey")?;
    let name = sanitize_text(text_field("name")?);
    let symbol = sanitize_text(text_field("symbol")?);

    if !is_base58_address(mint) {
        return Err(ParseError::InvalidField("mint"));
    }
    if !is_base58_address(creator) {
        return Err(ParseError::InvalidField("traderPublicKey"));
    }
    // The entity requires a non-empty text: nothing left after cleaning counts as invalid.
    for (key, value) in [("name", &name), ("symbol", &symbol)] {
        if value.is_empty() {
            return Err(ParseError::InvalidField(key));
        }
    }

    Ok(NewTokenEvent {
        mint: mint.to_owned(),
        name,
        symbol,
        creator: creator.to_owned(),
        bonding_curve: pump_fun_curve(object),
        metadata_cid: object
            .get("uri")
            .and_then(Value::as_str)
            .and_then(ipfs_cid)
            .map(str::to_owned),
    })
}

/// The curve address of a Pump.fun token. The stream also carries other launchpads, whose curves
/// this worker cannot read: following one would spend Helius credits for nothing. An event that
/// names no pool is taken for Pump.fun.
fn pump_fun_curve(event: &Map<String, Value>) -> Option<String> {
    let is_pump_fun: bool = match event.get("pool") {
        None => true,
        Some(pool) => pool.as_str() == Some(PUMP_FUN_POOL),
    };
    let address: &str = event.get("bondingCurveKey")?.as_str()?;
    (is_pump_fun && is_base58_address(address)).then(|| address.to_owned())
}

fn is_base58_address(text: &str) -> bool {
    ADDRESS_LEN.contains(&text.len()) && text.chars().all(|c| BASE58.contains(c))
}

/// Makes creator-written text safe to store and to log: control characters and every invisible
/// character ([`is_default_ignorable`]) are dropped (a newline would forge a log line, U+202E
/// would reverse the display, U+200B would hide inside a look-alike name), the ends are trimmed, and the length is capped at [`MAX_TEXT_CHARS`] characters.
fn sanitize_text(text: &str) -> String {
    let kept: String = text
        .chars()
        .filter(|c| !c.is_control() && !is_default_ignorable(*c) && !is_line_break(*c))
        .collect();
    kept.trim().chars().take(MAX_TEXT_CHARS).collect()
}

/// U+2028 LINE SEPARATOR and U+2029 PARAGRAPH SEPARATOR: not control characters, yet a front end
/// or a CSV export may break a line on them.
fn is_line_break(c: char) -> bool {
    matches!(c, '\u{2028}' | '\u{2029}')
}

/// Unicode `Default_Ignorable_Code_Point` (DerivedCoreProperties.txt): characters a renderer shows
/// as nothing — zero-width space/joiners, bidi marks and overrides (LRM/RLM, LRE..RLO, LRI..PDI),
/// word joiner, BOM, variation selectors, tag characters, Hangul fillers… Invisible, so they let
/// a name look identical to another one (`PEPE` vs `PE\u{200b}PE`). Accepted costs for a token
/// name: emoji sequences lose their joiners (👨‍👩‍👧 → 👨👩👧), the emoji presentation selector
/// U+FE0F goes (❤️ → ❤, keycaps like 1️⃣ break) and so do tag sequences (subdivision flags).
/// Table checked against Unicode 16.0 DerivedCoreProperties, reserved slots (2065, FFF0–FFF8,
/// E0000–E0FFF) included on purpose: a new Unicode version is a deliberate update.
fn is_default_ignorable(c: char) -> bool {
    matches!(
        c,
        '\u{00ad}'
            | '\u{034f}'
            | '\u{061c}'
            | '\u{115f}'..='\u{1160}'
            | '\u{17b4}'..='\u{17b5}'
            | '\u{180b}'..='\u{180f}'
            | '\u{200b}'..='\u{200f}'
            | '\u{202a}'..='\u{202e}'
            | '\u{2060}'..='\u{206f}'
            | '\u{3164}'
            | '\u{fe00}'..='\u{fe0f}'
            | '\u{feff}'
            | '\u{ffa0}'
            | '\u{fff0}'..='\u{fff8}'
            | '\u{1bca0}'..='\u{1bca3}'
            | '\u{1d173}'..='\u{1d17a}'
            | '\u{e0000}'..='\u{e0fff}'
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::utils::text::SNIPPET_CHARS;

    // Shapes rebuilt from the field list of the Go client `codingsandmore/pumpfun-portal`
    // (commit 4d23701a01db, 2024-05-30) and its README values; `name`, `symbol`, `uri`, `pool`
    // come from PumpPortal usage reports, NOT from a source this session could quote.
    // Addresses are synthetic but base58-shaped. Replace by a live capture when one exists.
    const MINT: &str = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
    const CREATOR: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

    const CURVE: &str = "3HrBUqXV4Kgi5LdoXFz7tbXQmdRrHzdyCkuBUHNiuKhE";

    fn create_event() -> String {
        format!(
            r#"{{"signature":"5jVYmDKvNrAGnbdYWqBbCzUVcwQLRdhGXZZJ4NQJbYMf5Ty7rkJq7oc3yTpQ8xJfSA7wzeHmp5J3PcM5R4y6hQ7z",
"mint":"{MINT}","traderPublicKey":"{CREATOR}","txType":"create","initialBuy":59141732.283464,
"bondingCurveKey":"{CURVE}","vTokensInBondingCurve":1013858267.716536,
"vSolInBondingCurve":31.749999999999982,"marketCapSol":31.31,"name":"Frog Coin","symbol":"FROG",
"uri":"https://ipfs.io/ipfs/QmPRr4EMmAqukrEYhm2o3yoaBLtHTugdRk17HpWEY32vCK","pool":"pump"}}"#
        )
    }

    #[test]
    fn reads_a_creation_event() {
        let event = parse_new_token(&create_event()).unwrap();
        assert_eq!(
            event,
            NewTokenEvent {
                mint: MINT.into(),
                name: "Frog Coin".into(),
                symbol: "FROG".into(),
                creator: CREATOR.into(),
                bonding_curve: Some(CURVE.into()),
                metadata_cid: Some("QmPRr4EMmAqukrEYhm2o3yoaBLtHTugdRk17HpWEY32vCK".into()),
            }
        );
    }

    #[test]
    fn a_missing_or_unusable_curve_address_never_loses_the_token() {
        let key = format!(r#""bondingCurveKey":"{CURVE}""#);
        let cases = [
            ("absent", create_event().replace(&format!("{key},"), "")),
            (
                "not text",
                create_event().replace(&key, r#""bondingCurveKey":5"#),
            ),
            (
                "null",
                create_event().replace(&key, r#""bondingCurveKey":null"#),
            ),
            (
                "not base58",
                create_event().replace(CURVE, "not-base58-0OIl"),
            ),
            (
                "other launchpad",
                create_event().replace(r#""pool":"pump""#, r#""pool":"bonk""#),
            ),
            (
                "pool null",
                create_event().replace(r#""pool":"pump""#, r#""pool":null"#),
            ),
        ];
        for (case, text) in cases {
            assert_ne!(text, create_event(), "{case}: the event was not changed");
            assert_eq!(
                parse_new_token(&text).unwrap().bonding_curve,
                None,
                "{case}"
            );
        }
        let without_pool = create_event().replace(r#","pool":"pump""#, "");
        assert!(
            parse_new_token(&without_pool)
                .unwrap()
                .bonding_curve
                .is_some()
        );
    }

    #[test]
    fn unknown_extra_fields_and_missing_optional_fields_are_fine() {
        let minimal = format!(
            r#"{{"txType":"create","mint":"{MINT}","traderPublicKey":"{CREATOR}","name":"A","symbol":"B","brandNew":{{"x":1}}}}"#
        );
        assert!(parse_new_token(&minimal).is_ok());
    }

    #[test]
    fn a_wrongly_typed_numeric_field_does_not_break_parsing() {
        // The numeric fields are deliberately not read (units unconfirmed): a string where a
        // number is expected must not drop the token.
        let odd = create_event().replace("59141732.283464", "\"59141732.283464\"");
        assert!(parse_new_token(&odd).is_ok());
    }

    #[test]
    fn bad_messages_are_refused_with_a_precise_reason() {
        let no_name = create_event().replace(r#""name":"Frog Coin","#, "");
        let bad_mint = create_event().replace(MINT, "not-base58-0OIl");
        let blank_name = create_event().replace("Frog Coin", "   ");
        let only_control = create_event().replace("FROG", "\\n\\t");
        let trade = create_event().replace(r#""create""#, r#""buy""#);
        let cases: Vec<(String, ParseError)> = vec![
            ("not json".into(), ParseError::Malformed(String::new())),
            ("[1,2]".into(), ParseError::NotAnObject("[1,2]".into())),
            ("42".into(), ParseError::NotAnObject("42".into())),
            ("{}".into(), ParseError::NotACreation(None)),
            (no_name, ParseError::MissingField("name")),
            (bad_mint, ParseError::InvalidField("mint")),
            (blank_name, ParseError::InvalidField("name")),
            (only_control, ParseError::InvalidField("symbol")),
            (trade, ParseError::NotACreation(Some("buy".into()))),
        ];
        for (input, expected) in cases {
            let got = parse_new_token(&input).unwrap_err();
            // `Malformed` carries serde's text: compare the variant only.
            assert_eq!(
                std::mem::discriminant(&got),
                std::mem::discriminant(&expected),
                "{input:.60} → {got:?}"
            );
            if !matches!(expected, ParseError::Malformed(_)) {
                assert_eq!(got, expected, "{input:.60}");
            }
        }
    }

    #[test]
    fn hostile_name_and_symbol_are_cleaned_not_refused() {
        // The text is written by token creators: the token is still recorded, with a safe text
        // (a rejected token would be a token lost for a cosmetic reason).
        let spoofed = create_event()
            .replace("FROG", "FR\\nO\\u0007G\\u202e")
            .replace("Frog Coin", &format!("  {}  ", "x".repeat(300)));
        let event = parse_new_token(&spoofed).unwrap();
        assert_eq!(event.symbol, "FROG");
        assert_eq!(event.name, "x".repeat(MAX_TEXT_CHARS));
    }

    #[test]
    fn cleaning_keeps_ordinary_text_untouched() {
        assert_eq!(sanitize_text("Frog Coin 🐸"), "Frog Coin 🐸");
        assert_eq!(sanitize_text("  padded "), "padded");
        // Truncation counts characters, never cuts one in the middle.
        let long = "é".repeat(MAX_TEXT_CHARS + 10);
        assert_eq!(sanitize_text(&long).chars().count(), MAX_TEXT_CHARS);
    }

    #[test]
    fn invisible_characters_are_dropped_so_a_name_cannot_hide_inside_a_look_alike() {
        let hidden =
            "P\u{200b}E\u{200c}P\u{200d}E\u{2060}\u{feff}\u{00ad}\u{e0041}\u{fe0f}\u{3164}";
        assert_eq!(sanitize_text(hidden), "PEPE");
        // Visible text around them is untouched, accents and emoji included.
        assert_eq!(sanitize_text("Café\u{200b} 🐸"), "Café 🐸");
        assert_eq!(sanitize_text("one\u{2028}two\u{2029}"), "onetwo");
        // Pinned cost: the emoji presentation selector goes too.
        assert_eq!(sanitize_text("❤\u{fe0f}"), "❤");
        // Range ends of the property are covered.
        for c in [
            '\u{180b}',
            '\u{180f}',
            '\u{206f}',
            '\u{fff8}',
            '\u{1bca3}',
            '\u{1d17a}',
            '\u{e0fff}',
        ] {
            assert!(is_default_ignorable(c), "{:?}", c);
        }
        for c in ['a', 'é', '🐸', '\u{2070}', '\u{fe10}'] {
            assert!(!is_default_ignorable(c), "{:?}", c);
        }
    }

    #[test]
    fn a_server_notice_is_cleaned_like_creator_text() {
        assert_eq!(
            parse_new_token(r#"{"message":"ok\nFAKE LOG LINE\u202e"}"#),
            Err(ParseError::Notice("okFAKE LOG LINE".into()))
        );
    }

    #[test]
    fn server_messages_are_recognised_not_mistaken_for_tokens() {
        assert_eq!(
            parse_new_token(r#"{"message":"Successfully subscribed to keys."}"#),
            Err(ParseError::Notice(
                "Successfully subscribed to keys.".into()
            ))
        );
        assert!(matches!(
            parse_new_token(r#"{"errors":["nope"]}"#),
            Err(ParseError::ServerError(_))
        ));
    }

    #[test]
    fn error_snippets_are_bounded() {
        let long = format!(r#"{{"message":"{}"}}"#, "a".repeat(10_000));
        match parse_new_token(&long) {
            Err(ParseError::Notice(text)) => assert_eq!(text.chars().count(), SNIPPET_CHARS),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn hostile_input_never_panics() {
        let big = "[".repeat(100_000);
        let inputs = [
            "",
            "null",
            "true",
            "\u{0}",
            "{\"txType\":null}",
            "{\"txType\":1}",
            "{\"txType\":\"create\"}",
            "{\"txType\":\"create\",\"mint\":5}",
            "{\"message\":null,\"errors\":null}",
            "\u{feff}{}",
            "{\"mint\":\"é\"}",
            big.as_str(),
        ];
        for input in inputs {
            let _ = parse_new_token(input);
        }
    }
}
