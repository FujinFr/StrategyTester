//! The clock, as the core reads it.

use chrono::Utc;

/// Seconds since 1970. A clock set before that reads 0, at which nothing looks recent.
pub(crate) fn unix_now() -> u64 {
    u64::try_from(Utc::now().timestamp()).unwrap_or(0)
}
