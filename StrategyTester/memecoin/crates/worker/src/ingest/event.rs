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

use serde_json::Value;
use thiserror::Error;

/// Longest `name` / `symbol` accepted. On-chain they are far shorter; this only stops absurd input
/// (the text is written by token creators: untrusted).
const MAX_TEXT_CHARS: usize = 256;
/// A Solana address in base58 is 32 to 44 characters.
const ADDRESS_LEN: std::ops::RangeInclusive<usize> = 32..=44;
/// The base58 alphabet of Bitcoin/Solana: no `0`, `O`, `I`, `l`.
const BASE58: &str = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/// How much of a bad message is kept in an error (and so in the logs).
const SNIPPET_CHARS: usize = 120;

/// What the worker keeps from a creation event.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewTokenEvent {
    /// Base58 address of the token mint (the business key).
    pub mint: String,
    pub name: String,
    pub symbol: String,
    /// Base58 address of the creating wallet (`traderPublicKey` on the wire).
    pub creator: String,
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
            return Err(ParseError::Notice(snippet(message)));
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
    })
}

fn is_base58_address(text: &str) -> bool {
    ADDRESS_LEN.contains(&text.len()) && text.chars().all(|c| BASE58.contains(c))
}

/// Makes creator-written text safe to store and to log: control characters and invisible
/// direction overrides are dropped (a newline would forge a log line, U+202E would reverse the
/// display), the ends are trimmed, and the length is capped at [`MAX_TEXT_CHARS`] characters.
fn sanitize_text(text: &str) -> String {
    let kept: String = text
        .chars()
        .filter(|c| !c.is_control() && !is_direction_override(*c))
        .collect();
    kept.trim().chars().take(MAX_TEXT_CHARS).collect()
}

/// Bidirectional marks and overrides (LRM/RLM, LRE..RLO, LRI..PDI): invisible, used to spoof text.
fn is_direction_override(c: char) -> bool {
    matches!(c, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
}

/// First characters of untrusted text, for an error message.
fn snippet(text: &str) -> String {
    text.chars().take(SNIPPET_CHARS).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    // Shapes rebuilt from the field list of the Go client `codingsandmore/pumpfun-portal`
    // (commit 4d23701a01db, 2024-05-30) and its README values; `name`, `symbol`, `uri`, `pool`
    // come from PumpPortal usage reports, NOT from a source this session could quote.
    // Addresses are synthetic but base58-shaped. Replace by a live capture when one exists.
    const MINT: &str = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
    const CREATOR: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

    fn create_event() -> String {
        format!(
            r#"{{"signature":"5jVYmDKvNrAGnbdYWqBbCzUVcwQLRdhGXZZJ4NQJbYMf5Ty7rkJq7oc3yTpQ8xJfSA7wzeHmp5J3PcM5R4y6hQ7z",
"mint":"{MINT}","traderPublicKey":"{CREATOR}","txType":"create","initialBuy":59141732.283464,
"bondingCurveKey":"3HrBUqXV4Kgi5LdoXFz7tbXQmdRrHzdyCkuBUHNiuKhE","vTokensInBondingCurve":1013858267.716536,
"vSolInBondingCurve":31.749999999999982,"marketCapSol":31.31,"name":"Frog Coin","symbol":"FROG",
"uri":"https://ipfs.io/ipfs/Qmexample","pool":"pump"}}"#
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
            }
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
