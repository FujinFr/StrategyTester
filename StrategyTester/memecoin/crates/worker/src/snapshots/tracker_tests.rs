use std::time::{Duration, Instant};

use chrono::{DateTime, TimeZone, Utc};
use memecoin_core::CurveState;

use super::*;
use crate::pubsub::AccountUpdate;
use crate::snapshots::account::{DISCRIMINATOR, PUMP_PROGRAM_ID};

const MINT: &str = "MintAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const CURVE: &str = "CurveAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const WINDOW: Duration = Duration::from_secs(120);
const SUB: u64 = 1_872_434;

// ── helpers ────────────────────────────────────────────────────────────────────────────────

fn state(virtual_sol: u64) -> CurveState {
    CurveState {
        virtual_sol_reserves: virtual_sol,
        virtual_token_reserves: 1_073_000_000_000_000,
        real_sol_reserves: virtual_sol - 30_000_000_000,
        real_token_reserves: 793_100_000_000_000,
        complete: false,
    }
}

/// Bytes of a `BondingCurve` account (inverse of `decode_bonding_curve`), 206 bytes like a live one.
fn account(state: &CurveState, quote_mint: [u8; 32]) -> Vec<u8> {
    let mut data = Vec::with_capacity(206);
    data.extend_from_slice(&DISCRIMINATOR);
    data.extend_from_slice(&state.virtual_token_reserves.to_le_bytes());
    data.extend_from_slice(&state.virtual_sol_reserves.to_le_bytes());
    data.extend_from_slice(&state.real_token_reserves.to_le_bytes());
    data.extend_from_slice(&state.real_sol_reserves.to_le_bytes());
    data.extend_from_slice(&1_000_000_000_000_000u64.to_le_bytes()); // token_total_supply
    data.push(u8::from(state.complete));
    data.extend_from_slice(&[7; 32]); // creator
    data.extend_from_slice(&[0, 0]); // is_mayhem_mode, is_cashback_coin
    data.extend_from_slice(&quote_mint);
    data.resize(206, 0);
    data
}

const SOL_QUOTE: [u8; 32] = [0; 32];
const USDC_QUOTE: [u8; 32] = [9; 32];

fn update(slot: u64, state: &CurveState) -> AccountUpdate {
    AccountUpdate {
        subscription: SUB,
        slot,
        owner: PUMP_PROGRAM_ID.to_owned(),
        data: account(state, SOL_QUOTE),
    }
}

fn wall() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, 18, 10, 0, 0).unwrap()
}

fn ms(n: u64) -> Duration {
    Duration::from_millis(n)
}

/// A connected tracker following `MINT` with an active subscription `SUB`, started at `t0`.
fn following(t0: Instant) -> Tracker {
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);
    let Some(Action::Subscribe { request_id, .. }) = tracker.start(MINT, CURVE, t0, WINDOW) else {
        panic!("a new token must be subscribed");
    };
    assert_eq!(tracker.on_subscribe_ack(request_id, SUB, t0), None);
    tracker
}

fn is_unsubscribe_of(action: &Action, subscription: u64) -> bool {
    matches!(action, Action::Unsubscribe { subscription: s, .. } if *s == subscription)
}

// ── start ──────────────────────────────────────────────────────────────────────────────────

#[test]
fn a_new_token_is_subscribed_by_its_curve_address() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);

    let action = tracker.start(MINT, CURVE, t0, WINDOW);

    assert!(matches!(action, Some(Action::Subscribe { ref address, .. }) if address == CURVE));
    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.stats().started, 1);
}

#[test]
fn a_token_already_followed_is_not_subscribed_twice() {
    let t0 = Instant::now();
    let mut tracker = following(t0);

    assert_eq!(tracker.start(MINT, CURVE, t0, WINDOW), None);
    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.stats().already_tracked, 1);
}

#[test]
fn past_max_live_a_new_token_is_counted_and_not_followed() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(1);
    tracker.on_connected(t0);
    tracker.start(MINT, CURVE, t0, WINDOW);

    assert_eq!(tracker.start("OtherMint", "OtherCurve", t0, WINDOW), None);
    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.stats().over_capacity, 1);
}

#[test]
fn request_ids_are_never_reused() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);
    let ids: Vec<u64> = ["A", "B", "C"]
        .iter()
        .filter_map(|mint| match tracker.start(mint, CURVE, t0, WINDOW) {
            Some(Action::Subscribe { request_id, .. }) => Some(request_id),
            _ => None,
        })
        .collect();

    assert_eq!(ids.len(), 3);
    assert!(ids[0] < ids[1] && ids[1] < ids[2]);
}

#[test]
fn a_token_started_while_disconnected_waits_for_the_connection() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);

    assert_eq!(tracker.start(MINT, CURVE, t0, WINDOW), None);
    assert_eq!(tracker.live(), 1);

    let actions = tracker.on_connected(t0 + ms(10));
    assert!(matches!(actions.as_slice(), [Action::Subscribe { address, .. }] if address == CURVE));
}

// ── subscription answers ───────────────────────────────────────────────────────────────────

#[test]
fn an_ack_that_arrives_after_the_window_is_unsubscribed_at_once() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);
    let Some(Action::Subscribe { request_id, .. }) = tracker.start(MINT, CURVE, t0, WINDOW) else {
        panic!("subscribe expected");
    };

    let action = tracker.on_subscribe_ack(request_id, SUB, t0 + WINDOW);

    assert!(action.as_ref().is_some_and(|a| is_unsubscribe_of(a, SUB)));
    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.stats().expired, 1);
}

#[test]
fn an_ack_for_a_token_expired_by_the_tick_is_unsubscribed() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);
    let Some(Action::Subscribe { request_id, .. }) = tracker.start(MINT, CURVE, t0, WINDOW) else {
        panic!("subscribe expected");
    };
    assert!(tracker.on_tick(t0 + WINDOW).is_empty()); // still pending: nothing to unsubscribe yet

    let action = tracker.on_subscribe_ack(request_id, SUB, t0 + WINDOW + ms(5));

    assert!(action.as_ref().is_some_and(|a| is_unsubscribe_of(a, SUB)));
}

#[test]
fn an_unknown_ack_id_is_ignored() {
    let t0 = Instant::now();
    let mut tracker = following(t0);

    assert_eq!(tracker.on_subscribe_ack(999, 42, t0), None);
    assert_eq!(tracker.live(), 1);
}

#[test]
fn a_refused_subscription_stops_following_the_token() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);
    let Some(Action::Subscribe { request_id, .. }) = tracker.start(MINT, CURVE, t0, WINDOW) else {
        panic!("subscribe expected");
    };

    tracker.on_request_error(request_id);

    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.stats().subscribe_refused, 1);
    // A late ack for the refused request must not revive the token.
    assert_eq!(tracker.on_subscribe_ack(request_id, SUB, t0), None);
}

// ── account notifications ──────────────────────────────────────────────────────────────────

#[test]
fn a_new_state_is_written_with_its_slot_and_reception_time() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let s = state(31_000_000_000);

    let actions = tracker.on_account(&update(100, &s), t0 + ms(500), wall());

    assert_eq!(
        actions,
        vec![Action::Write(Snapshot {
            mint: MINT.to_owned(),
            slot: 100,
            captured_at: wall(),
            state: s,
        })]
    );
    assert_eq!(tracker.stats().written, 1);
}

#[test]
fn an_identical_state_is_skipped() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let s = state(31_000_000_000);
    tracker.on_account(&update(100, &s), t0, wall());

    assert!(tracker.on_account(&update(101, &s), t0, wall()).is_empty());
    assert_eq!(tracker.stats().unchanged, 1);
}

#[test]
fn an_older_slot_is_skipped_even_with_a_new_state() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    tracker.on_account(&update(100, &state(31_000_000_000)), t0, wall());

    assert!(
        tracker
            .on_account(&update(99, &state(32_000_000_000)), t0, wall())
            .is_empty()
    );
    assert_eq!(tracker.stats().stale, 1);
}

#[test]
fn a_completed_curve_is_written_then_unsubscribed() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let done = CurveState {
        complete: true,
        ..state(115_000_000_000)
    };

    let actions = tracker.on_account(&update(100, &done), t0, wall());

    assert!(
        matches!(actions.as_slice(), [Action::Write(_), unsubscribe] if is_unsubscribe_of(unsubscribe, SUB))
    );
    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.stats().completed, 1);
}

#[test]
fn a_non_sol_curve_is_counted_unsubscribed_and_never_written() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let usdc = AccountUpdate {
        data: account(&state(31_000_000_000), USDC_QUOTE),
        ..update(100, &state(31_000_000_000))
    };

    let actions = tracker.on_account(&usdc, t0, wall());

    assert!(matches!(actions.as_slice(), [unsubscribe] if is_unsubscribe_of(unsubscribe, SUB)));
    assert_eq!(tracker.stats().other_quote, 1);
    assert_eq!(tracker.stats().written, 0);
}

#[test]
fn an_account_no_longer_owned_by_pump_fun_stops_the_follow_up() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let closed = AccountUpdate {
        owner: "11111111111111111111111111111111".to_owned(),
        data: Vec::new(),
        ..update(100, &state(31_000_000_000))
    };

    let actions = tracker.on_account(&closed, t0, wall());

    assert!(matches!(actions.as_slice(), [unsubscribe] if is_unsubscribe_of(unsubscribe, SUB)));
    assert_eq!(tracker.stats().foreign_owner, 1);
}

#[test]
fn undecodable_bytes_are_counted_and_the_follow_up_goes_on() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let broken = AccountUpdate {
        data: vec![1, 2, 3],
        ..update(100, &state(31_000_000_000))
    };

    assert!(tracker.on_account(&broken, t0, wall()).is_empty());
    assert_eq!(tracker.stats().decode_errors, 1);
    assert_eq!(tracker.live(), 1);
    assert_eq!(
        tracker
            .on_account(&update(101, &state(31_000_000_000)), t0, wall())
            .len(),
        1
    );
}

#[test]
fn a_notification_of_an_unknown_subscription_is_ignored() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let stranger = AccountUpdate {
        subscription: SUB + 1,
        ..update(100, &state(31_000_000_000))
    };

    assert!(tracker.on_account(&stranger, t0, wall()).is_empty());
    assert_eq!(tracker.stats().unknown_subscription, 1);
}

// ── observation window ─────────────────────────────────────────────────────────────────────

#[test]
fn the_window_is_kept_to_the_millisecond() {
    let t0 = Instant::now();
    let mut tracker = following(t0);

    assert!(tracker.on_tick(t0 + WINDOW - ms(1)).is_empty());
    assert_eq!(tracker.live(), 1);

    let actions = tracker.on_tick(t0 + WINDOW);
    assert!(matches!(actions.as_slice(), [unsubscribe] if is_unsubscribe_of(unsubscribe, SUB)));
    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.stats().expired, 1);
}

#[test]
fn a_notification_at_the_deadline_is_not_written() {
    let t0 = Instant::now();
    let mut tracker = following(t0);

    let actions = tracker.on_account(&update(100, &state(31_000_000_000)), t0 + WINDOW, wall());

    assert!(matches!(actions.as_slice(), [unsubscribe] if is_unsubscribe_of(unsubscribe, SUB)));
    assert_eq!(tracker.stats().written, 0);
    assert_eq!(tracker.stats().expired, 1);
}

#[test]
fn each_token_keeps_the_window_it_started_with() {
    // The degraded mode only shortens the window of tokens started after it (ADR-018).
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);
    tracker.start("Normal", "CurveN", t0, WINDOW);
    tracker.start("Degraded", "CurveD", t0, Duration::from_secs(60));

    tracker.on_tick(t0 + Duration::from_secs(60));

    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.next_deadline(), Some(t0 + WINDOW));
}

#[test]
fn next_deadline_is_the_earliest_one() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    assert_eq!(tracker.next_deadline(), None);

    tracker.start("A", "CurveA", t0, WINDOW);
    tracker.start("B", "CurveB", t0 + ms(1), Duration::from_secs(10));

    assert_eq!(
        tracker.next_deadline(),
        Some(t0 + ms(1) + Duration::from_secs(10))
    );
}

// ── connection loss ────────────────────────────────────────────────────────────────────────

#[test]
fn after_a_reconnection_only_the_live_tokens_are_subscribed_again() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);
    tracker.start("Short", "CurveS", t0, Duration::from_secs(10));
    tracker.start("Long", "CurveL", t0, WINDOW);

    tracker.on_disconnected();
    let actions = tracker.on_connected(t0 + Duration::from_secs(30));

    assert!(
        matches!(actions.as_slice(), [Action::Subscribe { address, .. }] if address == "CurveL")
    );
    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.stats().expired, 1);
}

#[test]
fn old_subscription_ids_are_forgotten_on_disconnection() {
    let t0 = Instant::now();
    let mut tracker = following(t0);

    tracker.on_disconnected();

    // A frame of the dead connection must not be written.
    assert!(
        tracker
            .on_account(&update(100, &state(31_000_000_000)), t0, wall())
            .is_empty()
    );
    assert_eq!(tracker.stats().unknown_subscription, 1);
}

#[test]
fn an_expiry_while_disconnected_sends_nothing() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    tracker.on_disconnected();

    assert!(tracker.on_tick(t0 + WINDOW).is_empty());
    assert_eq!(tracker.live(), 0);
}

#[test]
fn the_last_state_survives_a_reconnection() {
    // The first notification after resubscribing repeats the current state: it is not a new snapshot.
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let s = state(31_000_000_000);
    tracker.on_account(&update(100, &s), t0, wall());

    tracker.on_disconnected();
    let actions = tracker.on_connected(t0 + ms(10));
    let [Action::Subscribe { request_id, .. }] = actions.as_slice() else {
        panic!("one resubscription expected");
    };
    tracker.on_subscribe_ack(*request_id, SUB + 7, t0 + ms(20));
    let again = AccountUpdate {
        subscription: SUB + 7,
        ..update(100, &s)
    };

    assert!(tracker.on_account(&again, t0 + ms(30), wall()).is_empty());
    assert_eq!(tracker.stats().unchanged, 1);
}

#[test]
fn a_late_ack_of_an_old_request_does_not_activate_a_restarted_token() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900);
    tracker.on_connected(t0);
    let Some(Action::Subscribe {
        request_id: old, ..
    }) = tracker.start(MINT, CURVE, t0, WINDOW)
    else {
        panic!("subscribe expected");
    };
    tracker.on_tick(t0 + WINDOW); // ends while still pending
    let restart = t0 + WINDOW + ms(1);
    assert!(tracker.start(MINT, CURVE, restart, WINDOW).is_some());

    let action = tracker.on_subscribe_ack(old, SUB, restart);

    assert!(action.as_ref().is_some_and(|a| is_unsubscribe_of(a, SUB)));
    // The old subscription must not feed the new follow-up.
    assert!(
        tracker
            .on_account(&update(100, &state(31_000_000_000)), restart, wall())
            .is_empty()
    );
    assert_eq!(tracker.live(), 1);
}
