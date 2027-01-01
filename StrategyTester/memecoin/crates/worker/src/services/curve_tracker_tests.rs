use std::time::{Duration, Instant};

use chrono::{DateTime, TimeZone, Utc};
use memecoin_core::CurveState;

use super::*;
use crate::integrations::pumpfun::bonding_curve::{DISCRIMINATOR, PUMP_PROGRAM_ID};
use crate::integrations::solana_pubsub::AccountUpdate;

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
const OTHER_QUOTE: [u8; 32] = [9; 32];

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

/// A connected tracker whose `MINT` subscription is sent (request id returned), not yet acked.
fn pending(t0: Instant) -> (Tracker, u64) {
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
    tracker.on_connected(t0);
    let Some(Action::Subscribe { request_id, .. }) = tracker.start(MINT, CURVE, t0, WINDOW) else {
        panic!("a new token must be subscribed");
    };
    (tracker, request_id)
}

/// A connected tracker following `MINT` with an active subscription `SUB`, started at `t0`.
fn following(t0: Instant) -> Tracker {
    let (mut tracker, request_id) = pending(t0);
    assert_eq!(tracker.on_subscribe_ack(request_id, SUB, t0), None);
    tracker
}

fn unsubscribe_request_id(actions: &[Action]) -> u64 {
    actions
        .iter()
        .find_map(|action| match action {
            Action::Unsubscribe { request_id, .. } => Some(*request_id),
            _ => None,
        })
        .expect("an unsubscribe was expected")
}

/// `ended`: the actions of the call that ended the token followed on `SUB`. A frame of `SUB`
/// arriving later is never written: it counts as `after_unsubscribe` until the unsubscribe ack,
/// then as an anomaly (`unknown_subscription`).
fn assert_late_frames_are_dropped(mut tracker: Tracker, ended: &[Action], now: Instant) {
    let request_id = unsubscribe_request_id(ended);
    let late = update(200, &state(33_000_000_000));

    assert!(tracker.on_account(&late, now, wall()).is_empty());
    assert_eq!(tracker.stats().after_unsubscribe, 1);
    assert_eq!(tracker.stats().unknown_subscription, 0);

    tracker.on_unsubscribe_ack(request_id);
    assert!(tracker.on_account(&late, now, wall()).is_empty());
    assert_eq!(tracker.stats().after_unsubscribe, 1);
    assert_eq!(tracker.stats().unknown_subscription, 1);
}

fn is_unsubscribe_of(action: &Action, subscription: u64) -> bool {
    matches!(action, Action::Unsubscribe { subscription: s, .. } if *s == subscription)
}

// ── start ──────────────────────────────────────────────────────────────────────────────────

#[test]
fn a_new_token_is_subscribed_by_its_curve_address() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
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
    let mut tracker = Tracker::new(1, REPEAT_AFTER);
    tracker.on_connected(t0);
    tracker.start(MINT, CURVE, t0, WINDOW);

    assert_eq!(tracker.start("OtherMint", "OtherCurve", t0, WINDOW), None);
    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.stats().over_capacity, 1);
}

#[test]
fn a_token_started_while_disconnected_waits_for_the_connection() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900, REPEAT_AFTER);

    assert_eq!(tracker.start(MINT, CURVE, t0, WINDOW), None);
    assert_eq!(tracker.live(), 1);

    let actions = tracker.on_connected(t0 + ms(10));
    assert!(matches!(actions.as_slice(), [Action::Subscribe { address, .. }] if address == CURVE));
}

// ── subscription answers ───────────────────────────────────────────────────────────────────

#[test]
fn a_token_given_more_time_outlives_its_first_deadline_then_ends_once() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let first: Instant = tracker.next_deadline().unwrap();
    assert!(!tracker.extend("unknown", t0, WINDOW * 2));
    assert_eq!(tracker.stats().extend_missed, 1);
    assert!(tracker.extend(MINT, t0, ms(1)));
    assert_eq!(
        tracker.next_deadline(),
        Some(first),
        "never brought forward"
    );
    assert!(tracker.extend(MINT, first - ms(1), ms(5_001)));
    assert!(tracker.on_tick(first).is_empty());
    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.next_deadline(), Some(first + ms(5_000)));
    assert_eq!(
        tracker.on_tick(first + ms(5_000)).len(),
        1,
        "one unsubscribe"
    );
    assert_eq!((tracker.live(), tracker.stats().expired), (0, 1));
}

#[test]
fn an_ack_that_arrives_after_the_window_is_unsubscribed_at_once() {
    let t0 = Instant::now();
    let (mut tracker, request_id) = pending(t0);

    let action = tracker.on_subscribe_ack(request_id, SUB, t0 + WINDOW);

    assert!(action.as_ref().is_some_and(|a| is_unsubscribe_of(a, SUB)));
    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.stats().expired, 1);
}

#[test]
fn an_ack_for_a_token_expired_by_the_tick_is_unsubscribed() {
    let t0 = Instant::now();
    let (mut tracker, request_id) = pending(t0);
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
fn an_invalid_params_error_ends_the_follow_up_at_once() {
    let t0 = Instant::now();
    let (mut tracker, request_id) = pending(t0);

    assert_eq!(tracker.on_request_error(request_id, -32602), None);

    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.stats().subscribe_refused, 1);
    assert_eq!(tracker.stats().subscribe_retried, 0);
    // A late ack for the refused request must not revive the token.
    assert_eq!(tracker.on_subscribe_ack(request_id, SUB, t0), None);
    assert_eq!(tracker.live(), 0);
}

#[test]
fn a_transient_error_is_retried_twice_with_new_ids_then_ends_the_follow_up() {
    let t0 = Instant::now();
    let (mut tracker, first) = pending(t0);

    let Some(Action::Subscribe {
        request_id: second,
        address,
    }) = tracker.on_request_error(first, -32000)
    else {
        panic!("a first retry was expected");
    };
    assert_eq!(address, CURVE);
    assert!(second > first);
    // The refused request is forgotten: its ack cannot hijack the retry.
    assert_eq!(tracker.on_subscribe_ack(first, SUB, t0), None);

    let Some(Action::Subscribe {
        request_id: third, ..
    }) = tracker.on_request_error(second, -32005)
    else {
        panic!("a second retry was expected");
    };
    assert!(third > second);
    assert_eq!(tracker.live(), 1);

    assert_eq!(tracker.on_request_error(third, -32000), None);
    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.stats().subscribe_retried, 2);
    assert_eq!(tracker.stats().subscribe_refused, 1);
}

#[test]
fn a_retried_subscription_becomes_active_on_its_ack() {
    let t0 = Instant::now();
    let (mut tracker, first) = pending(t0);
    let Some(Action::Subscribe { request_id, .. }) = tracker.on_request_error(first, -32000) else {
        panic!("a retry was expected");
    };

    assert_eq!(tracker.on_subscribe_ack(request_id, SUB, t0), None);

    let actions = tracker.on_account(&update(100, &state(31_000_000_000)), t0, wall());
    assert_eq!(actions.len(), 1);
}

#[test]
fn an_error_for_an_acked_or_unknown_request_changes_nothing() {
    let t0 = Instant::now();
    let (mut tracker, request_id) = pending(t0);
    tracker.on_subscribe_ack(request_id, SUB, t0);

    assert_eq!(tracker.on_request_error(request_id, -32602), None);
    assert_eq!(tracker.on_request_error(999, -32000), None);

    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.stats().subscribe_refused, 0);
    assert_eq!(tracker.stats().subscribe_retried, 0);
    assert_eq!(
        tracker
            .on_account(&update(100, &state(31_000_000_000)), t0, wall())
            .len(),
        1
    );
}

#[test]
fn a_refused_unsubscribe_is_forgotten() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let ended = tracker.on_tick(t0 + WINDOW);
    let request_id = unsubscribe_request_id(&ended);

    assert_eq!(tracker.on_request_error(request_id, -32602), None);

    // No ack will ever come for it: a frame of the old subscription is an anomaly again.
    let late = update(200, &state(33_000_000_000));
    assert!(tracker.on_account(&late, t0 + WINDOW, wall()).is_empty());
    assert_eq!(tracker.stats().unknown_subscription, 1);
    assert_eq!(tracker.stats().subscribe_refused, 0);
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
            is_repeat: false,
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
    let other = AccountUpdate {
        data: account(&state(31_000_000_000), OTHER_QUOTE),
        ..update(100, &state(31_000_000_000))
    };

    let actions = tracker.on_account(&other, t0, wall());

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
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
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
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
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
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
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
fn a_notification_after_a_reconnection_with_the_same_state_is_not_a_change() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let s = state(31_000_000_000);
    tracker.on_account(&update(100, &s), t0, wall());

    tracker.on_disconnected();
    let actions = tracker.on_connected(t0 + ms(10));
    let [Action::Subscribe { request_id, .. }] = actions.as_slice() else {
        panic!("one resubscription expected");
    };
    assert_eq!(
        tracker.on_subscribe_ack(*request_id, SUB + 7, t0 + ms(20)),
        None
    );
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
    let (mut tracker, old) = pending(t0);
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

#[test]
fn a_stale_heap_item_does_not_end_a_restarted_token() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let done = CurveState {
        complete: true,
        ..state(115_000_000_000)
    };
    tracker.on_account(&update(100, &done), t0, wall()); // ends the token, its heap item stays
    let restart = t0 + Duration::from_secs(30);
    assert!(tracker.start(MINT, CURVE, restart, WINDOW).is_some());

    assert!(tracker.on_tick(t0 + WINDOW).is_empty());

    assert_eq!(tracker.live(), 1);
    assert_eq!(tracker.next_deadline(), Some(restart + WINDOW));
}

#[test]
fn a_pending_subscription_survives_a_disconnection_under_its_new_id() {
    let t0 = Instant::now();
    let (mut tracker, old) = pending(t0);

    tracker.on_disconnected();
    let actions = tracker.on_connected(t0 + ms(10));
    let [
        Action::Subscribe {
            request_id: new, ..
        },
    ] = actions.as_slice()
    else {
        panic!("one resubscription expected");
    };

    // The ack of the dead connection's request is ignored: the entry still waits for the new one.
    assert_eq!(tracker.on_subscribe_ack(old, SUB, t0 + ms(20)), None);
    let frame = update(100, &state(31_000_000_000));
    assert!(tracker.on_account(&frame, t0 + ms(25), wall()).is_empty());
    assert_eq!(tracker.stats().unknown_subscription, 1);
    assert_eq!(tracker.live(), 1);

    assert_eq!(tracker.on_subscribe_ack(*new, SUB, t0 + ms(30)), None);
    assert_eq!(tracker.on_account(&frame, t0 + ms(35), wall()).len(), 1);
}

#[test]
fn a_disconnection_forgets_the_unsubscribes_in_flight() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    tracker.on_tick(t0 + WINDOW);

    tracker.on_disconnected();

    let late = update(200, &state(33_000_000_000));
    assert!(tracker.on_account(&late, t0 + WINDOW, wall()).is_empty());
    assert_eq!(tracker.stats().after_unsubscribe, 0);
    assert_eq!(tracker.stats().unknown_subscription, 1);
}

// ── late frames after an end ───────────────────────────────────────────────────────────────

#[test]
fn frames_after_a_completion_are_dropped() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let done = CurveState {
        complete: true,
        ..state(115_000_000_000)
    };
    let ended = tracker.on_account(&update(100, &done), t0, wall());

    assert_late_frames_are_dropped(tracker, &ended, t0);
}

#[test]
fn frames_after_a_non_sol_quote_are_dropped() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let other = AccountUpdate {
        data: account(&state(31_000_000_000), OTHER_QUOTE),
        ..update(100, &state(31_000_000_000))
    };
    let ended = tracker.on_account(&other, t0, wall());

    assert_late_frames_are_dropped(tracker, &ended, t0);
}

#[test]
fn frames_after_a_foreign_owner_are_dropped() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let closed = AccountUpdate {
        owner: "11111111111111111111111111111111".to_owned(),
        ..update(100, &state(31_000_000_000))
    };
    let ended = tracker.on_account(&closed, t0, wall());

    assert_late_frames_are_dropped(tracker, &ended, t0);
}

#[test]
fn frames_after_an_expiry_are_dropped() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let ended = tracker.on_tick(t0 + WINDOW);

    assert_late_frames_are_dropped(tracker, &ended, t0 + WINDOW);
}

#[test]
fn frames_after_the_orphan_unsubscribe_of_a_late_ack_are_dropped() {
    let t0 = Instant::now();
    let (mut tracker, request_id) = pending(t0);
    tracker.on_tick(t0 + WINDOW); // ends while still pending
    let ended: Vec<Action> = tracker
        .on_subscribe_ack(request_id, SUB, t0 + WINDOW + ms(5))
        .into_iter()
        .collect();

    assert_late_frames_are_dropped(tracker, &ended, t0 + WINDOW);
}

// ── capacity, ordering, ids ────────────────────────────────────────────────────────────────

#[test]
fn a_slot_freed_by_an_end_can_be_taken_again() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(1, REPEAT_AFTER);
    tracker.on_connected(t0);
    tracker.start(MINT, CURVE, t0, WINDOW);
    tracker.on_tick(t0 + WINDOW);

    let action = tracker.start("OtherMint", "OtherCurve", t0 + WINDOW, WINDOW);

    assert!(
        matches!(action, Some(Action::Subscribe { ref address, .. }) if address == "OtherCurve")
    );
    assert_eq!(tracker.stats().over_capacity, 0);
}

#[test]
fn an_overflowing_window_is_not_followed() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
    tracker.on_connected(t0);

    assert_eq!(tracker.start(MINT, CURVE, t0, Duration::MAX), None);

    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.stats().started, 0);
    assert_eq!(tracker.next_deadline(), None);
}

#[test]
fn tokens_are_subscribed_again_in_mint_order() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
    for (mint, curve) in [
        ("MintC", "CurveC"),
        ("MintA", "CurveA"),
        ("MintB", "CurveB"),
    ] {
        tracker.start(mint, curve, t0, WINDOW);
    }

    let addresses: Vec<String> = tracker
        .on_connected(t0)
        .into_iter()
        .filter_map(|action| match action {
            Action::Subscribe { address, .. } => Some(address),
            _ => None,
        })
        .collect();

    assert_eq!(addresses, ["CurveA", "CurveB", "CurveC"]);
}

#[test]
fn request_ids_are_never_reused() {
    let t0 = Instant::now();
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
    tracker.on_connected(t0);
    let mut ids = Vec::new();
    let mut collect = |actions: Vec<Action>| {
        for action in actions {
            match action {
                Action::Subscribe { request_id, .. } | Action::Unsubscribe { request_id, .. } => {
                    ids.push(request_id);
                }
                Action::Write(_) => {}
            }
        }
    };

    collect(
        tracker
            .start("MintA", "CurveA", t0, WINDOW)
            .into_iter()
            .collect(),
    );
    collect(
        tracker
            .start("MintB", "CurveB", t0, Duration::from_secs(10))
            .into_iter()
            .collect(),
    );
    collect(tracker.on_tick(t0 + Duration::from_secs(10))); // MintB ends while pending: nothing
    collect(tracker.on_subscribe_ack(1, SUB, t0).into_iter().collect());
    let done = CurveState {
        complete: true,
        ..state(115_000_000_000)
    };
    collect(tracker.on_account(&update(100, &done), t0, wall())); // Write + Unsubscribe
    tracker.start("MintC", "CurveC", t0 + ms(1), WINDOW);
    tracker.on_disconnected();
    collect(tracker.on_connected(t0 + ms(2))); // MintC resubscribed

    assert_eq!(ids.len(), 4, "ids: {ids:?}");
    assert!(ids.windows(2).all(|pair| pair[0] < pair[1]), "ids: {ids:?}");
}

// ── shutdown ───────────────────────────────────────────────────────────────────────────────

#[test]
fn shutdown_unsubscribes_every_active_subscription_and_forgets_every_token() {
    let t0 = Instant::now();
    let mut tracker = following(t0); // MINT, active on SUB
    let Some(Action::Subscribe { request_id, .. }) = tracker.start("MintB", "CurveB", t0, WINDOW)
    else {
        panic!("a new token must be subscribed");
    };
    tracker.on_subscribe_ack(request_id, SUB + 1, t0);
    tracker.start("MintC", "CurveC", t0, WINDOW); // pending: no subscription to close yet

    let actions = tracker.shutdown();

    assert_eq!(actions.len(), 2, "{actions:?}");
    assert!(actions.iter().any(|a| is_unsubscribe_of(a, SUB)));
    assert!(actions.iter().any(|a| is_unsubscribe_of(a, SUB + 1)));
    assert_eq!(tracker.live(), 0);
    assert_eq!(tracker.next_deadline(), None);
    assert_eq!(tracker.stats().shut_down, 3);
}

#[test]
fn shutdown_of_an_idle_tracker_does_nothing() {
    let mut tracker = Tracker::new(900, REPEAT_AFTER);
    assert!(tracker.shutdown().is_empty());
    assert_eq!(tracker.stats().shut_down, 0);
}

#[test]
fn a_frame_arriving_after_shutdown_is_counted_as_late_not_written() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let ended = tracker.shutdown();
    assert_late_frames_are_dropped(tracker, &ended, t0);
}

// ── capture instants ───────────────────────────────────────────────────────────────────────

fn written_instants(actions: &[Action]) -> Vec<DateTime<Utc>> {
    actions
        .iter()
        .filter_map(|action| match action {
            Action::Write(snapshot) => Some(snapshot.captured_at),
            _ => None,
        })
        .collect()
}

#[test]
fn two_states_received_in_the_same_millisecond_get_distinct_capture_instants() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let instant = wall();

    let first = tracker.on_account(&update(100, &state(31_000_000_000)), t0, instant);
    let second = tracker.on_account(&update(101, &state(32_000_000_000)), t0, instant);
    // Even a wall clock that stepped back does not repeat or reverse an instant.
    let third = tracker.on_account(
        &update(102, &state(33_000_000_000)),
        t0,
        instant - chrono::Duration::seconds(5),
    );

    let instants: Vec<DateTime<Utc>> = [first, second, third]
        .iter()
        .flat_map(|actions| written_instants(actions))
        .collect();
    assert_eq!(instants.len(), 3);
    assert_eq!(instants[0], instant, "the first keeps its real instant");
    assert!(
        instants[0].timestamp_millis() < instants[1].timestamp_millis()
            && instants[1].timestamp_millis() < instants[2].timestamp_millis(),
        "{instants:?}"
    );
}

#[test]
fn a_later_frame_keeps_its_own_capture_instant() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    let later = wall() + chrono::Duration::seconds(3);

    tracker.on_account(&update(100, &state(31_000_000_000)), t0, wall());
    let actions = tracker.on_account(&update(101, &state(32_000_000_000)), t0, later);

    assert_eq!(written_instants(&actions), vec![later]);
}

#[test]
fn after_a_shutdown_a_new_token_waits_for_a_connection() {
    let t0 = Instant::now();
    let mut tracker = following(t0);
    tracker.shutdown();

    assert_eq!(tracker.start("MintB", "CurveB", t0, WINDOW), None);
    assert_eq!(tracker.live(), 1);
}

// ── quiet curves ───────────────────────────────────────────────────────────────────────────

/// A tracker whose `MINT` curve was written at `t0`, then said nothing.
fn quiet_since(t0: Instant) -> Tracker {
    let mut tracker = following(t0);
    tracker.on_account(&update(100, &state(31_000_000_000)), t0, wall());
    tracker
}

/// Resubscribes `MINT` after a cut, under `SUB`.
fn reconnect(tracker: &mut Tracker, now: Instant) {
    tracker.on_disconnected();
    let actions = tracker.on_connected(now);
    let [Action::Subscribe { request_id, .. }] = actions.as_slice() else {
        panic!("one resubscription expected");
    };
    tracker.on_subscribe_ack(*request_id, SUB, now);
}

#[test]
fn a_quiet_curve_is_written_again_as_a_repeat_dated_from_the_frame() {
    let t0 = Instant::now();
    let mut tracker = quiet_since(t0);
    let at = wall() + chrono::Duration::seconds(30);

    assert!(
        tracker
            .repeat_quiet(t0 + REPEAT_AFTER - ms(1), at)
            .is_empty()
    );
    assert_eq!(
        tracker.repeat_quiet(t0 + REPEAT_AFTER + REPEAT_CHECK_EVERY, at),
        vec![Action::Write(Snapshot {
            mint: MINT.to_owned(),
            slot: 100,
            captured_at: at,
            state: state(31_000_000_000),
            is_repeat: true,
        })]
    );
    assert_eq!(tracker.stats().repeated, 1);
    assert_eq!(tracker.stats().written, 1);
}

#[test]
fn a_repeat_waits_for_its_turn_like_a_change() {
    let t0 = Instant::now();
    let mut tracker = quiet_since(t0);
    assert_eq!(tracker.repeat_quiet(t0 + REPEAT_AFTER, wall()).len(), 1);

    let second = t0 + REPEAT_AFTER * 2;
    assert!(tracker.repeat_quiet(second - ms(1), wall()).is_empty());
    assert_eq!(
        tracker
            .repeat_quiet(second + REPEAT_CHECK_EVERY, wall())
            .len(),
        1
    );
}

#[test]
fn a_curve_that_moved_recently_or_never_spoke_is_not_repeated() {
    let t0 = Instant::now();
    let mut moved = quiet_since(t0);
    moved.on_account(&update(101, &state(32_000_000_000)), t0 + ms(9_000), wall());
    assert!(moved.repeat_quiet(t0 + REPEAT_AFTER, wall()).is_empty());

    assert!(
        following(t0)
            .repeat_quiet(t0 + REPEAT_AFTER, wall())
            .is_empty()
    );
}

#[test]
fn after_a_cut_nothing_is_repeated_until_the_curve_speaks_again() {
    let t0 = Instant::now();
    let mut tracker = quiet_since(t0);
    reconnect(&mut tracker, t0 + ms(10));

    let due = t0 + REPEAT_AFTER;
    assert!(tracker.repeat_quiet(due, wall()).is_empty());

    // The same state counts: it is what the curve is now.
    let heard = due + REPEAT_CHECK_EVERY;
    tracker.on_account(&update(100, &state(31_000_000_000)), heard, wall());
    assert_eq!(tracker.repeat_quiet(heard, wall()).len(), 1);
}

#[test]
fn after_an_unreadable_change_nothing_is_repeated() {
    let t0 = Instant::now();
    let mut tracker = quiet_since(t0);
    let broken = AccountUpdate {
        data: vec![1, 2, 3],
        ..update(101, &state(31_000_000_000))
    };
    tracker.on_account(&broken, t0 + ms(5), wall());

    assert!(tracker.repeat_quiet(t0 + REPEAT_AFTER, wall()).is_empty());
}

#[test]
fn past_its_window_a_curve_is_not_repeated() {
    let t0 = Instant::now();
    let mut tracker = quiet_since(t0);
    assert!(tracker.repeat_quiet(t0 + WINDOW, wall()).is_empty());
}
