//! The waits between two tries: of a database write (a few, short), of a connection (endless).

use std::time::Duration;

use backon::{BackoffBuilder, ExponentialBackoff, ExponentialBuilder};

const WRITE_RETRY_MIN: Duration = Duration::from_millis(100);
const WRITE_RETRY_MAX: Duration = Duration::from_secs(1);

/// Short exponential waits (100 ms, 200 ms … capped at 1 s) for a write tried `attempts` times in
/// all: the iterator yields `attempts - 1` waits, one between two tries. A database that blinks
/// (failover, dropped connection) must not lose a write, but the read loop must not wait long.
pub(crate) fn write_retry_waits(attempts: usize) -> ExponentialBackoff {
    ExponentialBuilder::default()
        .with_min_delay(WRITE_RETRY_MIN)
        .with_max_delay(WRITE_RETRY_MAX)
        .with_max_times(attempts.saturating_sub(1))
        .build()
}

/// How long to wait before each reconnection, for a loop that never gives up: growing waits, back
/// to the first one after a healthy session.
pub(crate) struct ReconnectWaits {
    min: Duration,
    max: Duration,
    healthy_after: Duration,
    waits: ExponentialBackoff,
}

impl ReconnectWaits {
    /// A session at least `healthy_after` long was healthy.
    pub(crate) fn new(min: Duration, max: Duration, healthy_after: Duration) -> Self {
        Self {
            min,
            max,
            healthy_after,
            waits: endless_waits(min, max),
        }
    }

    /// The wait before the next connection, given how long the session that just ended lasted.
    pub(crate) fn after(&mut self, session: Duration) -> Duration {
        if session >= self.healthy_after {
            self.waits = endless_waits(self.min, self.max);
        }
        // The iterator never ends (`without_max_times`); the fallback only satisfies the type.
        self.waits.next().unwrap_or(self.max)
    }
}

/// `min`, ×2, ×2 … capped at `max`, each with a random jitter on top that can double it (so the
/// longest wait is twice `max`).
fn endless_waits(min: Duration, max: Duration) -> ExponentialBackoff {
    ExponentialBuilder::default()
        .with_min_delay(min)
        .with_max_delay(max)
        .with_jitter()
        .without_max_times()
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn three_attempts_leave_two_waits_doubling_from_the_minimum() {
        // No jitter; the factor is a float, so the second wait is exact only to the microsecond.
        let waits: Vec<Duration> = write_retry_waits(3).collect();
        assert_eq!(waits.len(), 2);
        assert_eq!(waits[0], Duration::from_millis(100));
        assert!(waits[1].abs_diff(Duration::from_millis(200)) < Duration::from_millis(1));
    }

    #[test]
    fn the_waits_never_exceed_the_maximum() {
        assert!(write_retry_waits(20).all(|wait| wait <= WRITE_RETRY_MAX));
    }

    #[test]
    fn the_reconnection_waits_grow_from_the_minimum_and_never_end() {
        let (min, max) = (Duration::from_millis(100), Duration::from_millis(800));
        let mut reconnect = ReconnectWaits::new(min, max, Duration::from_secs(30));
        let waits: Vec<Duration> = (0..50).map(|_| reconnect.after(Duration::ZERO)).collect();
        assert!(waits[0] >= min && waits[0] <= 2 * min, "{waits:?}");
        assert!(
            waits[10..]
                .iter()
                .all(|wait| *wait >= max && *wait <= 2 * max),
            "{waits:?}"
        );
    }

    #[test]
    fn only_a_healthy_session_brings_the_waits_back_to_the_minimum() {
        let (min, max) = (Duration::from_millis(100), Duration::from_millis(800));
        let healthy = Duration::from_secs(30);
        let mut reconnect = ReconnectWaits::new(min, max, healthy);
        for _ in 0..10 {
            reconnect.after(Duration::ZERO);
        }
        let short = healthy - Duration::from_millis(1);
        assert!(reconnect.after(short) >= max, "still growing");
        assert!(reconnect.after(healthy) <= 2 * min, "started over");
        assert!(reconnect.after(short) >= 2 * min, "and grows again");
    }

    #[test]
    fn one_attempt_has_no_retry() {
        assert_eq!(write_retry_waits(1).count(), 0);
        assert_eq!(write_retry_waits(0).count(), 0);
    }
}
