//! The waits between the tries of a database write.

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
    fn one_attempt_has_no_retry() {
        assert_eq!(write_retry_waits(1).count(), 0);
        assert_eq!(write_retry_waits(0).count(), 0);
    }
}
