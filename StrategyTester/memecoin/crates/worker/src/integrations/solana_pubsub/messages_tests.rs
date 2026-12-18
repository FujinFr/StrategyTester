use super::*;
use crate::utils::text::SNIPPET_CHARS;
use proptest::prelude::*;

// Frames captured on 2026-12-17 from the public mainnet endpoint (wss://api.mainnet-beta.solana.com),
// same JSON-RPC pubsub protocol as Helius. Curve DC7Cf8AcXxd478xUQgAWraGaknS5a3XPJwxyPs5BgsMN of mint
// EUQXobe3FkCNdBwKFJvptBD8WM8mpvWDkXR83eyt6H4P, slot 482614560.
const LIVE_SUBSCRIBE_ACK: &str = r#"{"jsonrpc":"2.0","result":1872434,"id":1}"#;
const LIVE_ERROR: &str = r#"{"jsonrpc":"2.0","error":{"code":-32602,"message":"Invalid Request: Invalid pubkey provided"},"id":2}"#;
const LIVE_NOTIFICATION: &str = r#"{"jsonrpc":"2.0","method":"accountNotification","params":{"result":{"context":{"slot":482614560},"value":{"lamports":60860050,"data":["F7f4N2DYrGD02HzE9s0DAHvlq/8GAAAA9EBqeGXPAgB7OYgDAAAAAACAxqR+jQMAAF2jjxgE/Wwt2Jg2WR6pTFqJ5pO/zaMpf9HInk5gBUR+AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABytgIAAAAAABOXCAAAAAAAAACsI/wGAAAAAAAAAAAAAAAAAAAAAAAAACAdxBwAAAAAXaOPGAT9bC3YmDZZHqlMWonmk7/Noyl/0cieTmAFRH4=","base64"],"owner":"6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P","executable":false,"rentEpoch":18446744073709551615,"space":206}},"subscription":1872434}}"#;
const LIVE_UNSUBSCRIBE_ACK: &str = r#"{"jsonrpc":"2.0","result":true,"id":3}"#;

const PUMP_PROGRAM: &str = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
/// Anchor discriminator of the Pump.fun `BondingCurve` account (first 8 bytes).
const CURVE_DISCRIMINATOR: [u8; 8] = [23, 183, 248, 55, 96, 216, 172, 96];

/// The live notification with one JSON field replaced, for the negative cases.
fn notification_with(pointer: &str, replacement: Value) -> String {
    let mut frame: Value = serde_json::from_str(LIVE_NOTIFICATION).unwrap();
    *frame.pointer_mut(pointer).unwrap() = replacement;
    frame.to_string()
}

// --- requests -------------------------------------------------------------------------------

#[test]
fn subscribe_request_has_the_exact_wire_shape() {
    let sent: Value = serde_json::from_str(&subscribe_request(
        7,
        "DC7Cf8AcXxd478xUQgAWraGaknS5a3XPJwxyPs5BgsMN",
    ))
    .unwrap();
    assert_eq!(
        sent,
        json!({
            "jsonrpc": "2.0",
            "id": 7,
            "method": "accountSubscribe",
            "params": [
                "DC7Cf8AcXxd478xUQgAWraGaknS5a3XPJwxyPs5BgsMN",
                {"encoding": "base64", "commitment": "confirmed"}
            ]
        })
    );
}

#[test]
fn unsubscribe_request_has_the_exact_wire_shape() {
    let sent: Value = serde_json::from_str(&unsubscribe_request(8, 1_872_434)).unwrap();
    assert_eq!(
        sent,
        json!({"jsonrpc": "2.0", "id": 8, "method": "accountUnsubscribe", "params": [1_872_434]})
    );
}

#[test]
fn a_hostile_address_cannot_break_out_of_its_json_string() {
    let sent: Value = serde_json::from_str(&subscribe_request(1, r#"x","method":"evil"#)).unwrap();
    assert_eq!(sent["method"], "accountSubscribe");
    assert_eq!(sent["params"][0], r#"x","method":"evil"#);
}

// --- live frames ----------------------------------------------------------------------------

#[test]
fn live_subscribe_ack_gives_the_subscription_id() {
    assert_eq!(
        parse_incoming(LIVE_SUBSCRIBE_ACK),
        Ok(Incoming::SubscribeAck {
            id: 1,
            subscription: 1_872_434
        })
    );
}

#[test]
fn live_unsubscribe_ack_is_recognised() {
    assert_eq!(
        parse_incoming(LIVE_UNSUBSCRIBE_ACK),
        Ok(Incoming::UnsubscribeAck {
            id: 3,
            unsubscribed: true
        })
    );
}

#[test]
fn live_error_keeps_id_code_and_message() {
    assert_eq!(
        parse_incoming(LIVE_ERROR),
        Ok(Incoming::RpcError {
            id: Some(2),
            code: -32602,
            message: "Invalid Request: Invalid pubkey provided".to_owned(),
        })
    );
}

#[test]
fn live_notification_gives_slot_owner_and_the_206_curve_bytes() {
    let Ok(Incoming::Account(update)) = parse_incoming(LIVE_NOTIFICATION) else {
        panic!("expected an account update");
    };
    assert_eq!(update.subscription, 1_872_434);
    assert_eq!(update.slot, 482_614_560);
    assert_eq!(update.owner, PUMP_PROGRAM);
    assert_eq!(update.data.len(), 206);
    assert!(update.data.starts_with(&CURVE_DISCRIMINATOR));
}

// --- refusals -------------------------------------------------------------------------------

#[test]
fn an_encoding_other_than_base64_is_refused() {
    let frame = notification_with("/params/result/value/data/1", json!("base64+zstd"));
    assert_eq!(
        parse_incoming(&frame),
        Err(PubsubError::UnsupportedEncoding("base64+zstd".to_owned()))
    );
}

#[test]
fn invalid_base64_is_refused() {
    let frame = notification_with("/params/result/value/data/0", json!("not base64 !"));
    assert_eq!(parse_incoming(&frame), Err(PubsubError::BadBase64));
}

#[test]
fn data_above_the_cap_is_refused_before_decoding() {
    let big = "A".repeat(MAX_ENCODED_CHARS + 4);
    let frame = notification_with("/params/result/value/data/0", json!(big));
    assert!(matches!(
        parse_incoming(&frame),
        Err(PubsubError::DataTooLarge { .. })
    ));
}

#[test]
fn data_exactly_at_the_cap_is_accepted() {
    let encoded = STANDARD.encode(vec![0u8; MAX_ACCOUNT_DATA_BYTES]);
    let frame = notification_with("/params/result/value/data/0", json!(encoded));
    let Ok(Incoming::Account(update)) = parse_incoming(&frame) else {
        panic!("expected an account update");
    };
    assert_eq!(update.data.len(), MAX_ACCOUNT_DATA_BYTES);
}

#[test]
fn a_null_account_value_is_a_bad_field() {
    let frame = notification_with("/params/result/value", Value::Null);
    assert_eq!(parse_incoming(&frame), Err(PubsubError::BadField("value")));
}

#[test]
fn a_negative_slot_is_a_bad_field() {
    let frame = notification_with("/params/result/context/slot", json!(-1));
    assert_eq!(parse_incoming(&frame), Err(PubsubError::BadField("slot")));
}

#[test]
fn a_non_text_owner_is_a_bad_field() {
    let frame = notification_with("/params/result/value/owner", json!(42));
    assert_eq!(parse_incoming(&frame), Err(PubsubError::BadField("owner")));
}

#[test]
fn a_result_that_is_neither_id_nor_bool_is_a_bad_field() {
    let frame = r#"{"jsonrpc":"2.0","result":"yes","id":4}"#;
    assert_eq!(parse_incoming(frame), Err(PubsubError::BadField("result")));
}

#[test]
fn an_ack_without_id_is_a_bad_field() {
    assert_eq!(
        parse_incoming(r#"{"jsonrpc":"2.0","result":12}"#),
        Err(PubsubError::BadField("id"))
    );
}

#[test]
fn an_error_without_id_keeps_none() {
    let frame = r#"{"jsonrpc":"2.0","error":{"code":-32700,"message":"Parse error"},"id":null}"#;
    assert_eq!(
        parse_incoming(frame),
        Ok(Incoming::RpcError {
            id: None,
            code: -32700,
            message: "Parse error".to_owned()
        })
    );
}

#[test]
fn a_long_error_message_is_cut_to_the_snippet_length() {
    let frame =
        json!({"jsonrpc":"2.0","error":{"code":1,"message":"é".repeat(500)},"id":1}).to_string();
    let Ok(Incoming::RpcError { message, .. }) = parse_incoming(&frame) else {
        panic!("expected an rpc error");
    };
    assert_eq!(message.chars().count(), SNIPPET_CHARS);
}

#[test]
fn another_notification_method_is_unrecognised_with_a_bounded_name() {
    let frame = json!({"jsonrpc":"2.0","method":"x".repeat(500),"params":{}}).to_string();
    let Err(PubsubError::Unrecognised(Some(name))) = parse_incoming(&frame) else {
        panic!("expected unrecognised");
    };
    assert_eq!(name.chars().count(), SNIPPET_CHARS);
}

#[test]
fn not_json_and_not_an_object_are_refused() {
    assert!(matches!(
        parse_incoming("{oops"),
        Err(PubsubError::Malformed(_))
    ));
    assert_eq!(parse_incoming("[1,2]"), Err(PubsubError::NotAnObject));
}

#[test]
fn an_object_with_no_known_key_is_unrecognised() {
    assert_eq!(
        parse_incoming(r#"{"jsonrpc":"2.0"}"#),
        Err(PubsubError::Unrecognised(None))
    );
}

#[test]
fn one_byte_over_the_cap_is_refused_after_decoding() {
    // 1025 bytes still fit in the padded base64 length of 1024: only the decoded check catches it.
    let encoded = STANDARD.encode(vec![0u8; MAX_ACCOUNT_DATA_BYTES + 1]);
    assert!(encoded.len() <= MAX_ENCODED_CHARS);
    let frame = notification_with("/params/result/value/data/0", json!(encoded));
    assert_eq!(
        parse_incoming(&frame),
        Err(PubsubError::DataTooLarge {
            len: MAX_ACCOUNT_DATA_BYTES + 1
        })
    );
}

#[test]
fn a_frame_above_the_cap_is_refused_before_parsing() {
    let frame = format!("{{\"pad\":\"{}\"}}", "x".repeat(MAX_FRAME_BYTES));
    assert_eq!(
        parse_incoming(&frame),
        Err(PubsubError::FrameTooLarge { len: frame.len() })
    );
}

#[test]
fn a_null_error_next_to_a_result_is_an_ack() {
    let frame = r#"{"jsonrpc":"2.0","result":12,"error":null,"id":1}"#;
    assert_eq!(
        parse_incoming(frame),
        Ok(Incoming::SubscribeAck {
            id: 1,
            subscription: 12
        })
    );
}

#[test]
fn an_unsubscribe_refused_by_the_server_is_kept_as_false() {
    assert_eq!(
        parse_incoming(r#"{"jsonrpc":"2.0","result":false,"id":5}"#),
        Ok(Incoming::UnsubscribeAck {
            id: 5,
            unsubscribed: false
        })
    );
}

#[test]
fn an_owner_that_is_not_an_address_length_is_a_bad_field() {
    let frame = notification_with("/params/result/value/owner", json!("x".repeat(45)));
    assert_eq!(parse_incoming(&frame), Err(PubsubError::BadField("owner")));
}

#[test]
fn a_missing_owner_is_a_bad_field() {
    let mut frame: Value = serde_json::from_str(LIVE_NOTIFICATION).unwrap();
    frame["params"]["result"]["value"]
        .as_object_mut()
        .unwrap()
        .remove("owner");
    assert_eq!(
        parse_incoming(&frame.to_string()),
        Err(PubsubError::BadField("owner"))
    );
}

#[test]
fn data_as_a_plain_string_is_a_bad_field() {
    let frame = notification_with("/params/result/value/data", json!("AAAA"));
    assert_eq!(parse_incoming(&frame), Err(PubsubError::BadField("data")));
}

#[test]
fn a_notification_without_params_is_a_bad_field() {
    let frame = r#"{"jsonrpc":"2.0","method":"accountNotification"}"#;
    assert_eq!(parse_incoming(frame), Err(PubsubError::BadField("params")));
}

#[test]
fn an_empty_payload_gives_empty_data() {
    // A closed account comes back with no data: the decoder downstream reports it as too short.
    let frame = notification_with("/params/result/value/data/0", json!(""));
    let Ok(Incoming::Account(update)) = parse_incoming(&frame) else {
        panic!("expected an account update");
    };
    assert!(update.data.is_empty());
}

#[test]
fn method_takes_precedence_over_error() {
    let frame = r#"{"method":"slotNotification","error":{"code":1,"message":"m"}}"#;
    assert_eq!(
        parse_incoming(frame),
        Err(PubsubError::Unrecognised(Some(
            "slotNotification".to_owned()
        )))
    );
}

#[test]
fn a_newline_in_a_server_message_is_dropped() {
    let frame = r#"{"error":{"code":1,"message":"a\nFAKE LOG LINE"},"id":1}"#;
    let Ok(Incoming::RpcError { message, .. }) = parse_incoming(frame) else {
        panic!("expected an rpc error");
    };
    assert_eq!(message, "aFAKE LOG LINE");
}

#[test]
fn hostile_inputs_are_answered_without_panic() {
    let deep = "[".repeat(100_000);
    for text in [
        deep.as_str(),
        "",
        "\u{feff}{}",
        "null",
        r#"{"method":null}"#,
        r#"{"error":5}"#,
        r#"{"result":-1,"id":1}"#,
        r#"{"result":1.5,"id":1}"#,
        r#"{"result":1,"id":-1}"#,
    ] {
        // The answer does not matter here: only that there is one (serde caps nesting at 128).
        let _ = parse_incoming(text);
    }
}

proptest! {
    /// External input: whatever arrives, the parser answers and never panics.
    #[test]
    fn any_text_never_panics(text in ".{0,400}") {
        let _ = parse_incoming(&text);
    }

    /// Any field of the live notification replaced by any JSON scalar: never a panic.
    #[test]
    fn any_field_replacement_never_panics(
        pointer in prop::sample::select(vec![
            "/params", "/params/result", "/params/result/context", "/params/result/context/slot",
            "/params/result/value", "/params/result/value/data", "/params/result/value/data/0",
            "/params/result/value/data/1", "/params/result/value/owner", "/params/subscription",
        ]),
        replacement in prop_oneof![
            Just(Value::Null), any::<bool>().prop_map(Value::from), any::<i64>().prop_map(Value::from),
            any::<f64>().prop_map(|f| json!(f)), ".{0,40}".prop_map(Value::from), Just(json!([])), Just(json!({})),
        ],
    ) {
        let _ = parse_incoming(&notification_with(pointer, replacement));
    }

    /// Every subscribe request round-trips its id and address through JSON.
    #[test]
    fn subscribe_request_round_trips(id in any::<u64>(), address in ".{0,60}") {
        let sent: Value = serde_json::from_str(&subscribe_request(id, &address)).unwrap();
        prop_assert_eq!(sent["id"].as_u64(), Some(id));
        prop_assert_eq!(sent["params"][0].as_str(), Some(address.as_str()));
    }
}
