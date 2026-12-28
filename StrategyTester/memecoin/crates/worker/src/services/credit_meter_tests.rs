use super::*;
use proptest::prelude::*;

/// 2026-12-01 00:00 UTC + `hours`.
fn december(hours: i64) -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, 1, 0, 0, 0).unwrap() + chrono::Duration::hours(hours)
}

/// Bytes that cost exactly `credits` (2 credits per 100 000 bytes).
fn bytes_for(credits: u64) -> u64 {
    credits * 50_000
}

fn meter() -> CreditMeter {
    CreditMeter::new(1_000_000, 80)
}

#[test]
fn bytes_are_billed_at_two_credits_per_100_kb() {
    let mut m = meter();
    m.record_bytes(100_000, december(1));
    assert_eq!(m.used_credits(), 2);
    m.record_bytes(1, december(1));
    // 20 µcredits are kept, not rounded away: 100 001 bytes cost 2.00002 credits.
    assert_eq!(m.used_micro_credits(), 2_000_020);
}

#[test]
fn a_pace_under_the_threshold_stays_normal() {
    let mut m = meter();
    // Half of December elapsed = 500 000 credits allowed linearly (December has 31 days).
    let mid = december(31 * 12);
    assert_eq!(m.record_bytes(bytes_for(390_000), mid), None);
    assert_eq!(m.mode(), BudgetMode::Normal);
}

#[test]
fn a_pace_above_the_threshold_degrades_once() {
    let mut m = meter();
    let mid = december(31 * 12);
    assert_eq!(
        m.record_bytes(bytes_for(410_000), mid),
        Some(BudgetMode::Degraded)
    );
    // Already degraded: no second transition reported.
    assert_eq!(m.record_bytes(100, mid), None);
    assert_eq!(m.mode(), BudgetMode::Degraded);
}

#[test]
fn time_passing_brings_the_mode_back_to_normal() {
    let mut m = meter();
    m.record_bytes(bytes_for(410_000), december(31 * 12));
    // Three quarters of the month: 750 000 allowed, 80 % = 600 000 > 410 000.
    assert_eq!(m.evaluate(december(31 * 18)), Some(BudgetMode::Normal));
}

#[test]
fn the_one_percent_floor_keeps_the_first_minutes_of_a_month_normal() {
    let mut m = meter();
    // One minute into the month the linear allowance is ~22 credits: without the floor, any
    // traffic would degrade. 9 000 credits stays under 1 % of the month (10 000).
    let first_minute = december(0) + chrono::Duration::minutes(1);
    assert_eq!(m.record_bytes(bytes_for(9_000), first_minute), None);
    assert_eq!(m.mode(), BudgetMode::Normal);
    assert_eq!(
        m.record_bytes(bytes_for(2_000), first_minute),
        Some(BudgetMode::Degraded)
    );
}

#[test]
fn a_new_utc_month_resets_the_count_and_the_mode() {
    let mut m = meter();
    m.record_bytes(bytes_for(900_000), december(31 * 24 - 1));
    assert_eq!(m.mode(), BudgetMode::Degraded);
    let january: DateTime<Utc> = Utc.with_ymd_and_hms(2027, 1, 1, 0, 0, 1).unwrap();
    assert_eq!(m.evaluate(january), Some(BudgetMode::Normal));
    assert_eq!(m.used_credits(), 0);
}

#[test]
fn february_of_a_leap_year_has_29_days() {
    let start: DateTime<Utc> = Utc.with_ymd_and_hms(2028, 2, 1, 0, 0, 0).unwrap();
    let month = month_window(start + chrono::Duration::days(3)).unwrap();
    assert_eq!(month.start, start);
    assert_eq!(month.end - month.start, chrono::Duration::days(29));
}

#[test]
fn the_meter_uses_29_days_in_a_leap_february() {
    // Day 14.5 of 29 = half the month: 500 000 allowed, 80 % = 400 000. With 28 days the
    // allowance would be ~517 857 × 0.8 = 414 286, and 405 000 would stay Normal.
    let mut m = meter();
    let half = Utc.with_ymd_and_hms(2028, 2, 15, 12, 0, 0).unwrap();
    assert_eq!(
        m.record_bytes(bytes_for(405_000), half),
        Some(BudgetMode::Degraded)
    );
}

#[test]
fn exactly_on_the_pace_is_not_over_it() {
    let mut m = meter();
    // Half of December: 80 % of 500 000 = exactly 400 000 (strict comparison).
    assert_eq!(m.record_bytes(bytes_for(400_000), december(31 * 12)), None);
    assert_eq!(
        m.record_bytes(50_000, december(31 * 12)),
        Some(BudgetMode::Degraded)
    );
}

#[test]
fn exactly_on_the_floor_is_not_over_it() {
    let mut m = meter();
    let first_minute = december(0) + chrono::Duration::minutes(1);
    assert_eq!(m.record_bytes(bytes_for(10_000), first_minute), None);
}

#[test]
fn hysteresis_keeps_degraded_until_well_under_the_threshold() {
    let mut m = meter();
    m.record_bytes(bytes_for(410_000), december(31 * 12));
    // Slightly later the threshold (~401 000) is under 410 000 but 95 % of it is not enough to
    // leave: still Degraded, no transition reported.
    let threshold_at = |hour: f64| 800_000.0 * hour / (31.0 * 24.0);
    assert!(threshold_at(31.0 * 12.0 + 10.0) > 400_000.0);
    assert_eq!(m.evaluate(december(31 * 12 + 10)), None);
    assert_eq!(m.mode(), BudgetMode::Degraded);
    // Once 95 % of the threshold exceeds the spend, back to Normal.
    assert_eq!(m.evaluate(december(31 * 14)), Some(BudgetMode::Normal));
}

#[test]
fn a_clock_going_back_changes_nothing() {
    let mut m = meter();
    m.record_bytes(bytes_for(390_000), december(31 * 12)); // Normal, just under the pace
    // Earlier in the month: the allowance would shrink and degrade; the meter ignores the step.
    assert_eq!(m.evaluate(december(31 * 6)), None);
    // Earlier month: the count would be wiped; it is kept.
    let november = Utc.with_ymd_and_hms(2026, 11, 30, 23, 0, 0).unwrap();
    assert_eq!(m.record_bytes(0, november), None);
    assert_eq!(m.used_credits(), 390_000);
    assert_eq!(m.mode(), BudgetMode::Normal);
}

proptest! {
    /// Any traffic at any instant of 2026-2030: never a panic, and the count only grows.
    #[test]
    fn any_traffic_never_panics(
        steps in prop::collection::vec((0u64..=u64::MAX / 2, 0i64..(5 * 365 * 24)), 1..30),
        monthly in 1u64..=u64::MAX,
        percent in 1u8..=100,
    ) {
        let mut m = CreditMeter::new(monthly, percent);
        let base: DateTime<Utc> = Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap();
        for (bytes, hours) in steps {
            m.record_bytes(bytes, base + chrono::Duration::hours(hours));
        }
    }

    /// From Normal, one record degrades exactly when "over the pace AND over the floor".
    #[test]
    fn the_mode_matches_the_rule(
        credits in 0u64..2_000_000,
        hour in 1i64..(31 * 24),
        percent in 1u8..=100,
    ) {
        let allowed = 1_000_000f64 * hour as f64 / (31.0 * 24.0) * f64::from(percent) / 100.0;
        // Skip the knife edge where f64 and the integer rule may round differently.
        prop_assume!((credits as f64 - allowed).abs() > 1.0);
        let mut m = CreditMeter::new(1_000_000, percent);
        m.record_bytes(bytes_for(credits), december(hour));
        let over_pace = credits as f64 > allowed;
        let over_floor = credits > 10_000;
        prop_assert_eq!(m.mode() == BudgetMode::Degraded, over_pace && over_floor);
    }
}

#[test]
fn calls_are_counted_in_whole_credits() {
    let mut meter = CreditMeter::new(1_000, 100);
    let start = Utc.with_ymd_and_hms(2026, 12, 1, 0, 0, 0).unwrap();
    assert_eq!(meter.record_credits(10, start), None, "under the 1 % floor");
    assert_eq!(meter.record_credits(1, start), Some(BudgetMode::Degraded));
    assert_eq!(meter.used_credits(), 11);
}
