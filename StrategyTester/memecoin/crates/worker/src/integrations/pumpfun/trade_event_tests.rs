use super::*;
use proptest::prelude::*;

/// A live sale made through a bot's program, 2026-12-23 (compute-unit lines left out).
const LIVE_LOGS: [&str; 13] = [
    "Program GcKJeQNPbM1TmLo5EYj3bLanbnHWHgvTZjfbzK5VgjNc invoke [1]",
    "Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P invoke [2]",
    "Program log: Instruction: SellV3",
    "Program TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb invoke [3]",
    "Program log: Instruction: TransferChecked",
    "Program TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb success",
    LIVE_EVENT,
    "Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P invoke [3]",
    "Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P consumed 2197 of 157708 compute units",
    "Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P success",
    "Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P success",
    "Program data: AjEBABAAAAB9IescAAAAAAAAAAAAAAAAc9tUIQAAAACR9k0hAAAAAE0nVi8HAAAA",
    "Program GcKJeQNPbM1TmLo5EYj3bLanbnHWHgvTZjfbzK5VgjNc success",
];
const LIVE_EVENT: &str = "Program data: vdt/007mYe6hjAfVOUpu+k1QYCYr8KCGBN5j3WHs6BWzFmHBfgW6yQLjuSEAAAAAfYbYg7gRAAAA9l387pWWrV0tbiFByz1elDVk/6LsMMMJWLdv3/IZ+M5tUCxrAAAAAEtEnA0HAAAADEwq9HHGAwBLmHgRAAAAAAy0F6jgxwIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABfAAAAAAAAAJ0FUgAAAAAAQfWrUyHEQ0ZEijUpnJaAvZT+vZsl+N39eID6EuNZqHMeAAAAAAAAANTmGQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAHNlbGwAAAAAAAAAAAAAAAAAAAAAAIgTAAAAAAAAzgIpAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC47khAAAAAEtEnA0HAAAAS5h4EQAAAAAAAAAAAAAAAAAAAAAAAAAAB04iBQAAAAAAAAAAAAAAAAAAAAAAAAAA";
const SLOT: u64 = 485_172_900;
const PUMP_STARTS: &str = "Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P invoke [1]";

fn live_bytes() -> Vec<u8> {
    let payload = LIVE_EVENT.strip_prefix("Program data: ").unwrap();
    STANDARD.decode(payload).unwrap()
}

/// What Pump.fun logging `data` gives.
fn logged(data: &[u8]) -> LoggedTrades {
    let line = format!("Program data: {}", STANDARD.encode(data));
    trades_in_logs(&[PUMP_STARTS, &line], SLOT)
}

fn with_bytes(offset: usize, bytes: &[u8]) -> Vec<u8> {
    let mut data = live_bytes();
    data[offset..offset + bytes.len()].copy_from_slice(bytes);
    data
}

fn unreadable(found: &LoggedTrades) -> bool {
    found.trades.is_empty() && found.unreadable == 1
}

#[test]
fn reads_a_live_sale() {
    let found = trades_in_logs(&LIVE_LOGS, SLOT);
    assert_eq!(found.unreadable, 0);
    let [event] = &found.trades[..] else {
        panic!("{found:?}");
    };
    assert_eq!(event.mint, "BscV2BVeSBGzdrKdfjCCVGzTXLvo5CwyYjEkvG3AoFaQ");
    let seller = Address::from(event.trade.wallet).to_string();
    assert_eq!(seller, "HaiRCDQzRYPF6RdrthVZbkaT3oVHzgdT8sfEqVTLU81j");
    assert_eq!(
        event.trade,
        Trade {
            slot: SLOT,
            at: 1_798_066_285,
            wallet: event.trade.wallet,
            side: Side::Sell,
            sol_lamports: 565_830_402,
            tokens: 19_484_183_660_157,
            token_reserves_after: 1_062_617_660_148_748,
        }
    );
}

#[test]
fn reads_a_buy() {
    let found = logged(&with_bytes(IS_BUY_OFFSET, &[1]));
    assert_eq!(found.trades[0].trade.side, Side::Buy);
}

#[test]
fn keeps_every_trade_of_a_transaction_in_order() {
    let other = format!(
        "Program data: {}",
        STANDARD.encode(with_bytes(TOKEN_AMOUNT_OFFSET, &7u64.to_le_bytes()))
    );
    let found = trades_in_logs(&[PUMP_STARTS, LIVE_EVENT, &other], SLOT);
    let tokens: Vec<u64> = found
        .trades
        .iter()
        .map(|event| event.trade.tokens)
        .collect();
    assert_eq!(tokens, [19_484_183_660_157, 7]);
}

/// Any program can log the bytes of a trade that never happened.
#[test]
fn an_event_logged_by_another_program_is_ignored() {
    let evil = "Program GcKJeQNPbM1TmLo5EYj3bLanbnHWHgvTZjfbzK5VgjNc invoke [1]";
    let pump_ends = "Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P success";
    let imitation = "Program log: Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P invoke [2]";
    for logs in [
        vec![LIVE_EVENT],
        vec![evil, LIVE_EVENT],
        vec![evil, imitation, LIVE_EVENT],
        vec![evil, PUMP_STARTS, pump_ends, LIVE_EVENT],
        vec![PUMP_STARTS, evil, LIVE_EVENT],
    ] {
        assert_eq!(
            trades_in_logs(&logs, SLOT),
            LoggedTrades::default(),
            "{logs:?}"
        );
    }
}

/// The trade was made, then undone with the rest of the transaction.
#[test]
fn a_failed_transaction_holds_no_trade() {
    let failure =
        "Program GcKJeQNPbM1TmLo5EYj3bLanbnHWHgvTZjfbzK5VgjNc failed: custom program error: 0x1";
    let mut logs = LIVE_LOGS;
    logs[LIVE_LOGS.len() - 1] = failure;
    assert_eq!(trades_in_logs(&logs, SLOT), LoggedTrades::default());
}

#[test]
fn a_trade_paid_in_another_currency_is_left_out() {
    let data = live_bytes();
    let name_len = 4;
    let quote = IX_NAME_OFFSET + 4 + name_len + BEFORE_SHAREHOLDERS + 4;
    let found = logged(&with_bytes(quote, &[9; 32]));
    assert_eq!(found, LoggedTrades::default());
    // the same offset, moved by one shareholder
    let mut shared = data.clone();
    shared[quote - 4] = 1;
    shared.splice(quote..quote, [9; SHAREHOLDER_LEN]);
    assert_eq!(logged(&shared).trades, logged(&data).trades);
}

#[test]
fn another_event_of_the_program_is_not_a_trade() {
    assert_eq!(logged(&with_bytes(0, &[1])), LoggedTrades::default());
}

#[test]
fn what_cannot_be_read_is_counted() {
    for data in [
        with_bytes(IS_BUY_OFFSET, &[2]),
        with_bytes(TIMESTAMP_OFFSET, &(-1i64).to_le_bytes()),
        with_bytes(IX_NAME_OFFSET, &[255; 4]),
        live_bytes()[..300].to_vec(),
    ] {
        assert!(unreadable(&logged(&data)));
    }
    assert!(unreadable(&trades_in_logs(
        &[PUMP_STARTS, "Program data: %"],
        SLOT
    )));
}

proptest! {
    #[test]
    fn hostile_logs_never_panic(
        lines in proptest::collection::vec("(Program )?(data: |6EF8 |invoke |success|failed)?.{0,40}", 0..20),
        cut in 0usize..400,
        noise in any::<[u8; 8]>(),
    ) {
        let _ = trades_in_logs(&lines, SLOT);
        let mut data = live_bytes();
        data.truncate(cut);
        data.extend(noise);
        let _ = logged(&data);
    }
}
