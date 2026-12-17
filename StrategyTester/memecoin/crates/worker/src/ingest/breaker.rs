//! Circuit breaker in front of the token sink: while the database is down, stop waiting on it.
//!
//! ```text
//!  closed ──(open_after tokens lost in a row)──► open ──(cooldown elapsed)──► one probe write
//!    ▲                                            │ tokens skipped at once,        │
//!    └──────────── database answers ◄─────────────┘ counted, never waited on       │ fails → open again
//! ```
//!
//! Without it, every message waits for the full retry budget of a dead database (~10 s): the
//! read loop freezes and the websocket backlog grows. Tokens are already lost once the retries
//! are used up; the breaker only stops paying that wait for each of them.
//!
//! Only a failing database counts (`SinkError::transient`): a token the database refuses says
//! nothing about its health. Trade-offs, accepted: the probe is an ordinary write, so while the
//! database stays down the loop still waits up to `sink_timeout` once per cooldown; and tokens
//! that arrive during the cooldown are lost even if the database came back meanwhile (counted,
//! logged at each failed probe and at recovery).

use std::time::Duration;

use tokio::time::Instant;

/// When the breaker opens and how long it stays open.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BreakerConfig {
    /// Consecutive tokens lost (all write attempts failed) before the breaker opens. `0` is read as `1`.
    pub open_after: u32,
    /// How long writes are skipped once open, before one probe write is tried.
    pub cooldown: Duration,
}

impl Default for BreakerConfig {
    fn default() -> Self {
        Self {
            open_after: 3,
            cooldown: Duration::from_secs(30),
        }
    }
}

/// What the caller should do with the next token.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Gate {
    /// Write it (the breaker is closed, or this is the probe after the cooldown).
    Write,
    /// Skip it: the database was failing a moment ago.
    Skip,
}

/// State of the breaker. Lives across websocket sessions: a reconnection does not fix a database.
#[derive(Debug)]
pub struct SinkBreaker {
    config: BreakerConfig,
    lost_in_a_row: u32,
    open_until: Option<Instant>,
    skipped: u64,
}

impl SinkBreaker {
    pub fn new(config: BreakerConfig) -> Self {
        Self {
            config,
            lost_in_a_row: 0,
            open_until: None,
            skipped: 0,
        }
    }

    /// Whether the next token may be written at `now`. A skip is counted.
    pub fn gate(&mut self, now: Instant) -> Gate {
        match self.open_until {
            Some(until) if now < until => {
                self.skipped = self.skipped.saturating_add(1);
                Gate::Skip
            }
            _ => Gate::Write,
        }
    }

    /// The database answered (the write went through, or it refused this token): closes the breaker. Returns how many tokens were skipped while it
    /// was open (`0` if it was closed), so the caller can log the gap once.
    pub fn on_success(&mut self) -> u64 {
        self.lost_in_a_row = 0;
        self.open_until = None;
        std::mem::take(&mut self.skipped)
    }

    /// Tokens skipped since the breaker last closed. Not reset: lets the caller show the gap
    /// growing at each failed probe while the database stays down (`on_success` takes it).
    pub fn skipped_so_far(&self) -> u64 {
        self.skipped
    }

    /// A token was lost (every attempt failed, or the write timed out). Returns `true` when this
    /// failure opens (or re-opens, after a failed probe) the breaker.
    pub fn on_failure(&mut self, now: Instant) -> bool {
        self.lost_in_a_row = self.lost_in_a_row.saturating_add(1);
        if self.lost_in_a_row >= self.config.open_after.max(1) {
            self.open_until = Some(now + self.config.cooldown);
            return true;
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const COOLDOWN: Duration = Duration::from_secs(30);

    fn breaker(open_after: u32) -> SinkBreaker {
        SinkBreaker::new(BreakerConfig {
            open_after,
            cooldown: COOLDOWN,
        })
    }

    #[test]
    fn stays_closed_below_the_threshold() {
        let now = Instant::now();
        let mut b = breaker(3);
        assert!(!b.on_failure(now));
        assert!(!b.on_failure(now));
        assert_eq!(b.gate(now), Gate::Write);
    }

    #[test]
    fn a_success_resets_the_count_of_lost_tokens() {
        let now = Instant::now();
        let mut b = breaker(2);
        assert!(!b.on_failure(now));
        assert_eq!(b.on_success(), 0);
        assert!(!b.on_failure(now), "the count started again from zero");
    }

    #[test]
    fn opens_at_the_threshold_and_skips_until_the_cooldown() {
        let now = Instant::now();
        let mut b = breaker(2);
        b.on_failure(now);
        assert!(b.on_failure(now));
        assert_eq!(b.gate(now), Gate::Skip);
        assert_eq!(
            b.gate(now + COOLDOWN - Duration::from_millis(1)),
            Gate::Skip
        );
        assert_eq!(
            b.gate(now + COOLDOWN),
            Gate::Write,
            "the probe after the cooldown"
        );
    }

    #[test]
    fn a_failed_probe_opens_it_again_for_a_full_cooldown() {
        let now = Instant::now();
        let mut b = breaker(1);
        assert!(b.on_failure(now));
        let probe_at = now + COOLDOWN;
        assert_eq!(b.gate(probe_at), Gate::Write);
        assert!(b.on_failure(probe_at));
        assert_eq!(
            b.gate(probe_at + COOLDOWN - Duration::from_millis(1)),
            Gate::Skip
        );
    }

    #[test]
    fn a_successful_probe_closes_it_and_reports_the_skipped_tokens_once() {
        let now = Instant::now();
        let mut b = breaker(1);
        b.on_failure(now);
        assert_eq!(b.gate(now), Gate::Skip);
        assert_eq!(b.gate(now), Gate::Skip);
        assert_eq!(b.gate(now + COOLDOWN), Gate::Write);
        assert_eq!(b.on_success(), 2);
        assert_eq!(b.on_success(), 0);
        assert_eq!(
            b.gate(now),
            Gate::Write,
            "closed: writes allowed again inside the old cooldown"
        );
    }

    #[test]
    fn with_a_higher_threshold_one_failed_probe_is_enough_to_reopen() {
        let now = Instant::now();
        let mut b = breaker(3);
        for _ in 0..3 {
            b.on_failure(now);
        }
        let probe_at = now + COOLDOWN;
        assert_eq!(b.gate(probe_at), Gate::Write);
        assert!(
            b.on_failure(probe_at),
            "no need for 3 new losses: still failing"
        );
        assert_eq!(b.gate(probe_at), Gate::Skip);
    }

    #[test]
    fn a_failed_probe_keeps_the_running_count_of_skipped_tokens() {
        let now = Instant::now();
        let mut b = breaker(1);
        b.on_failure(now);
        assert_eq!(b.skipped_so_far(), 0);
        b.gate(now);
        b.gate(now);
        let probe_at = now + COOLDOWN;
        assert_eq!(b.gate(probe_at), Gate::Write);
        assert!(b.on_failure(probe_at));
        assert_eq!(
            b.skipped_so_far(),
            2,
            "readable at each failed probe, not reset by it"
        );
        b.gate(probe_at);
        assert_eq!(b.skipped_so_far(), 3);
        assert_eq!(
            b.on_success(),
            3,
            "the recovery still reports the whole gap"
        );
        assert_eq!(b.skipped_so_far(), 0);
    }

    #[test]
    fn zero_is_read_as_one() {
        let mut b = breaker(0);
        assert!(b.on_failure(Instant::now()));
    }
}
