use memecoin_core::PaperConfig;

use super::*;
use crate::config::Secret;

fn settings() -> SnapshotSettings {
    SnapshotSettings {
        helius_ws_url: Secret::new("wss://helius.example/?api-key=KEY".to_owned()),
        window: Duration::from_secs(300),
        degraded_window: Duration::from_secs(60),
        max_live: 42,
        raw_life: Duration::from_secs(1),
        monthly_credits: 1_000_000,
        budget_percent: 80,
    }
}

fn request(n: u32) -> StartRequest {
    StartRequest {
        mint: format!("Mint{n}"),
        address: format!("Curve{n}"),
    }
}

#[test]
fn only_the_normal_window_gets_the_margin_of_the_last_verdict() {
    let config = FeedConfig::from_settings(
        &settings(),
        Duration::from_millis(500),
        Duration::from_secs(20),
    );
    let longer = config.clone().past_the_last_verdict();
    assert_eq!(longer.window, config.window + LAST_VERDICT_MARGIN);
    assert_eq!(longer.degraded_window, config.degraded_window);
}

// ── TrackerHandle ──────────────────────────────────────────────────────────────────────────

#[test]
fn a_request_is_queued_while_there_is_room() {
    let (handle, mut receiver) = start_channel(2);
    assert!(handle.start(request(1)));
    assert!(handle.start(request(2)));
    assert_eq!(handle.dropped(), 0);
    assert!(matches!(receiver.try_recv(), Ok(FollowRequest::Start(asked)) if asked == request(1)));
}

#[test]
fn a_full_queue_loses_the_request_counts_it_and_never_waits() {
    let (handle, mut receiver) = start_channel(1);
    assert!(handle.start(request(1)));
    assert!(!handle.start(request(2)), "the second does not fit");
    assert!(
        !handle.clone().start(request(3)),
        "a clone shares the count"
    );
    assert_eq!(handle.dropped(), 2);
    assert!(matches!(receiver.try_recv(), Ok(FollowRequest::Start(asked)) if asked == request(1)));
    assert!(receiver.try_recv().is_err(), "the lost ones never arrive");
}

#[test]
fn a_stopped_feed_loses_the_request_too() {
    let (handle, receiver) = start_channel(4);
    drop(receiver);
    assert!(!handle.start(request(1)));
    assert_eq!(handle.dropped(), 1);
}

#[test]
fn a_zero_capacity_is_raised_to_one_instead_of_panicking() {
    let (handle, _receiver) = start_channel(0);
    assert!(handle.start(request(1)));
}

#[test]
fn from_settings_keeps_the_operators_values_and_the_production_limits() {
    let settings = settings();
    let config = FeedConfig::from_settings(
        &settings,
        Duration::from_millis(500),
        Duration::from_secs(20),
    );
    assert_eq!(config.url.expose(), settings.helius_ws_url.expose());
    assert_eq!(config.window, Duration::from_secs(300));
    assert_eq!(config.degraded_window, Duration::from_secs(60));
    assert_eq!(config.monthly_credits, 1_000_000);
    assert_eq!(config.budget_percent, 80);
    assert_eq!(config.max_live, 42);
    assert_eq!(config.reconnect_min, Duration::from_millis(500));
    assert_eq!(config.reconnect_max, Duration::from_secs(20));
    assert_eq!(config.repeat_after, REPEAT_AFTER);
    assert_eq!(config.ping_every, PING_EVERY);
    assert_eq!(config.write_queue, WRITE_QUEUE);
    assert_eq!(config.write_timeout, WRITE_TIMEOUT);
    assert_eq!(config.drain_timeout, DRAIN_TIMEOUT);
}

#[test]
fn a_quiet_curve_never_gets_too_old_for_the_simulation_on_a_live_connection() {
    // A second of margin for the check, one for the rounding of `CurvePoint::at`.
    let oldest: Duration = REPEAT_AFTER + PING_EVERY + PONG_TIMEOUT + Duration::from_secs(2);
    assert!(oldest < Duration::from_secs(PaperConfig::default().max_curve_age_secs));
}
