//! Helius credit meter: estimates what the curve-snapshot websocket costs and says when to slow
//! down (ADR-018). Pure: the caller passes the bytes received and the time.
//!
//! ```text
//!  credits used ▲            allowance (linear over the UTC month)
//!               │          ╱
//!               │        ╱ ·· percent % of it ── above: Degraded (shorter window)
//!               │      ╱ ··
//!   1 % floor ──┼────╱··───────  below the floor: always Normal (start of the month)
//!               └──────────────► time in the month
//! ```
//!
//! Price (Helius, free plan): a websocket subscription costs 2 credits per 100 000 bytes received,
//! i.e. 20 µcredits per byte; an HTTP call has a fixed price. Integer arithmetic only (`u128`): no rounding drift over a month.
//! The count lives in memory and restarts at zero with the process (decision v1, ADR-018).

use chrono::{DateTime, Datelike, Months, NaiveTime, TimeZone, Utc};

/// µcredits billed per byte received (2 credits / 100 000 bytes).
const MICRO_CREDITS_PER_BYTE: u128 = 20;
const MICRO_PER_CREDIT: u128 = 1_000_000;
/// Below this share of the month's credits the meter never degrades: the linear allowance of the
/// first minutes is tiny, and a single burst would otherwise flip the mode.
const FLOOR_PERCENT: u128 = 1;
/// Hysteresis: once degraded, the meter goes back to normal only under this share (in %) of the
/// entry threshold. Without it, a spend rate sitting on the threshold flips the mode (and logs a
/// transition) on every message.
const EXIT_SHARE_PERCENT: u128 = 95;

/// How the snapshot feed should behave. The mode only affects tokens tracked from now on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BudgetMode {
    /// Full observation window.
    Normal,
    /// Spending faster than allowed: shorter window for new tokens.
    Degraded,
}

/// Start (inclusive) and end (exclusive) of a UTC month.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct MonthWindow {
    start: DateTime<Utc>,
    end: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct CreditMeter {
    monthly_micro: u128,
    percent: u128,
    month: Option<MonthWindow>,
    /// Latest instant seen: the meter's clock never goes back (see [`CreditMeter::monotonic`]).
    last_seen: Option<DateTime<Utc>>,
    used_micro: u128,
    mode: BudgetMode,
}

impl CreditMeter {
    /// `monthly_credits`: the plan's credits per month; `percent`: share of the linear allowance
    /// above which the meter degrades (1..=100, checked by the settings).
    pub fn new(monthly_credits: u64, percent: u8) -> Self {
        Self {
            monthly_micro: u128::from(monthly_credits) * MICRO_PER_CREDIT,
            percent: u128::from(percent),
            month: None,
            last_seen: None,
            used_micro: 0,
            mode: BudgetMode::Normal,
        }
    }

    /// Adds the cost of `bytes` received at `now`. Returns the new mode when it changed.
    pub fn record_bytes(&mut self, bytes: u64, now: DateTime<Utc>) -> Option<BudgetMode> {
        self.record_micro(u128::from(bytes) * MICRO_CREDITS_PER_BYTE, now)
    }

    /// Adds the price of a call. Returns the new mode when it changed.
    pub fn record_credits(&mut self, credits: u64, now: DateTime<Utc>) -> Option<BudgetMode> {
        self.record_micro(u128::from(credits) * MICRO_PER_CREDIT, now)
    }

    fn record_micro(&mut self, micro: u128, now: DateTime<Utc>) -> Option<BudgetMode> {
        let now = self.monotonic(now);
        self.roll_month(now);
        self.used_micro = self.used_micro.saturating_add(micro);
        self.reassess(now)
    }

    /// Re-reads the mode at `now` (time passing raises the allowance). Returns it when it changed.
    pub fn evaluate(&mut self, now: DateTime<Utc>) -> Option<BudgetMode> {
        let now = self.monotonic(now);
        self.roll_month(now);
        self.reassess(now)
    }

    pub fn mode(&self) -> BudgetMode {
        self.mode
    }

    /// Whole credits used this month (for the periodic summary log).
    pub fn used_credits(&self) -> u64 {
        u64::try_from(self.used_micro / MICRO_PER_CREDIT).unwrap_or(u64::MAX)
    }

    pub fn used_micro_credits(&self) -> u128 {
        self.used_micro
    }

    /// The wall clock can step back (NTP, VM resume): that would shrink the allowance, or wipe
    /// the count when it crosses a month boundary. The meter keeps the latest instant it has seen.
    fn monotonic(&mut self, now: DateTime<Utc>) -> DateTime<Utc> {
        let now = self.last_seen.map_or(now, |seen| seen.max(now));
        self.last_seen = Some(now);
        now
    }

    /// A new UTC month starts the count again (the plan's credits reset monthly). The window is
    /// computed once per month, not on every message.
    fn roll_month(&mut self, now: DateTime<Utc>) {
        if self.month.is_some_and(|month| now < month.end) {
            return;
        }
        // `None` only past year 262 143: the meter then keeps its last month (no panic).
        if let Some(month) = month_window(now) {
            self.month = Some(month);
            self.used_micro = 0;
        }
    }

    /// Degraded iff `used > percent % × monthly × elapsed / length` AND `used > 1 % × monthly`;
    /// leaving Degraded needs the pace to fall under 95 % of that threshold. Multiplied out to
    /// stay in integers. With u64 inputs the products stay under ~1e37 < u128::MAX (~3.4e38):
    /// `saturating_*` is only a safety net.
    fn reassess(&mut self, now: DateTime<Utc>) -> Option<BudgetMode> {
        let month = self.month?;
        let elapsed_ms = millis(now - month.start);
        let length_ms = millis(month.end - month.start);
        let used_x100 = self.used_micro.saturating_mul(100);
        let mut threshold = self
            .percent
            .saturating_mul(self.monthly_micro)
            .saturating_mul(elapsed_ms);
        if self.mode == BudgetMode::Degraded {
            threshold = threshold.saturating_mul(EXIT_SHARE_PERCENT) / 100;
        }
        let over_pace = used_x100.saturating_mul(length_ms) > threshold;
        let over_floor = used_x100 > FLOOR_PERCENT.saturating_mul(self.monthly_micro);
        let mode = if over_pace && over_floor {
            BudgetMode::Degraded
        } else {
            BudgetMode::Normal
        };
        if mode == self.mode {
            return None;
        }
        self.mode = mode;
        Some(mode)
    }
}

/// The UTC month containing `now`.
fn month_window(now: DateTime<Utc>) -> Option<MonthWindow> {
    let first_day = now.date_naive().with_day(1)?;
    let start = Utc.from_utc_datetime(&first_day.and_time(NaiveTime::MIN));
    let end = start.checked_add_months(Months::new(1))?;
    Some(MonthWindow { start, end })
}

/// Milliseconds of a non-negative duration (a negative one counts as 0).
fn millis(duration: chrono::Duration) -> u128 {
    u128::try_from(duration.num_milliseconds()).unwrap_or(0)
}

#[cfg(test)]
#[path = "credit_meter_tests.rs"]
mod tests;
