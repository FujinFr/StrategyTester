//! Waiting at start-up for something another service prepares (the API's indexes), instead of
//! refusing at once: in `docker compose up` the worker may start before memecoin-api is done.
//!
//! ```text
//!  check ─ ready ───────────────────────────────► Ready
//!    │ not yet: wait 1 s, 2 s, 4 s … ≤ max_step   (cancellable)
//!    └─ still not ready after give_up_after ────► GaveUp   · error ─► Err (not retried)
//! ```

use std::future::Future;
use std::time::Duration;

use backon::{BackoffBuilder, ExponentialBuilder};
use tokio::time::{Instant, sleep};
use tokio_util::sync::CancellationToken;
use tracing::info;

/// How long and how often to check.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WaitSchedule {
    /// First wait after a "not yet".
    pub first: Duration,
    /// Ceiling of the growing wait.
    pub max_step: Duration,
    /// Total time after which the caller gives up.
    pub give_up_after: Duration,
}

impl Default for WaitSchedule {
    /// 1 s, doubling up to 10 s, for at most 2 minutes.
    fn default() -> Self {
        Self {
            first: Duration::from_secs(1),
            max_step: Duration::from_secs(10),
            give_up_after: Duration::from_secs(120),
        }
    }
}

/// How the wait ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Readiness {
    Ready,
    GaveUp,
    Cancelled,
}

/// Calls `check` until it answers `true`, the schedule runs out, or `cancel` fires. A check
/// that fails (`Err`) ends the wait with that error: a broken database is not "not ready yet".
/// `what` names the awaited thing in the one log line written on the first "not yet".
pub async fn wait_until_ready<F, Fut, E>(
    what: &str,
    mut check: F,
    schedule: WaitSchedule,
    cancel: &CancellationToken,
) -> Result<Readiness, E>
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Result<bool, E>>,
{
    let deadline: Instant = Instant::now() + schedule.give_up_after;
    let mut waits = ExponentialBuilder::default()
        .with_min_delay(schedule.first)
        .with_max_delay(schedule.max_step)
        .without_max_times()
        .build();
    let mut announced = false;
    loop {
        // A slow check (a driver timeout) must not delay a shutdown either.
        let ready: bool = tokio::select! {
            () = cancel.cancelled() => return Ok(Readiness::Cancelled),
            ready = check() => ready?,
        };
        if ready {
            return Ok(Readiness::Ready);
        }
        if !announced {
            info!(what, give_up_after = ?schedule.give_up_after, "not ready yet: waiting");
            announced = true;
        }
        let now: Instant = Instant::now();
        if now >= deadline {
            return Ok(Readiness::GaveUp);
        }
        // Never sleep past the deadline: the last check happens right at it.
        let step: Duration = waits
            .next()
            .unwrap_or(schedule.max_step)
            .min(deadline - now);
        tokio::select! {
            () = cancel.cancelled() => return Ok(Readiness::Cancelled),
            () = sleep(step) => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    const FAST: WaitSchedule = WaitSchedule {
        first: Duration::from_millis(1),
        max_step: Duration::from_millis(5),
        give_up_after: Duration::from_millis(200),
    };

    #[tokio::test]
    async fn ready_at_once_checks_once() {
        let calls = Cell::new(0);
        let result = wait_until_ready(
            "test",
            || {
                calls.set(calls.get() + 1);
                async { Ok::<bool, ()>(true) }
            },
            FAST,
            &CancellationToken::new(),
        )
        .await;
        assert_eq!(result, Ok(Readiness::Ready));
        assert_eq!(calls.get(), 1);
    }

    #[tokio::test]
    async fn waits_until_the_check_turns_true() {
        let calls = Cell::new(0);
        let result = wait_until_ready(
            "test",
            || {
                calls.set(calls.get() + 1);
                let ready = calls.get() >= 3;
                async move { Ok::<bool, ()>(ready) }
            },
            FAST,
            &CancellationToken::new(),
        )
        .await;
        assert_eq!(result, Ok(Readiness::Ready));
        assert_eq!(calls.get(), 3);
    }

    #[tokio::test]
    async fn gives_up_after_the_schedule() {
        let started = Instant::now();
        let result = wait_until_ready(
            "test",
            || async { Ok::<bool, ()>(false) },
            FAST,
            &CancellationToken::new(),
        )
        .await;
        assert_eq!(result, Ok(Readiness::GaveUp));
        assert!(started.elapsed() >= FAST.give_up_after);
        assert!(started.elapsed() < Duration::from_secs(2));
    }

    #[tokio::test]
    async fn an_error_ends_the_wait() {
        let result = wait_until_ready(
            "test",
            || async { Err::<bool, &str>("down") },
            FAST,
            &CancellationToken::new(),
        )
        .await;
        assert_eq!(result, Err("down"));
    }

    #[tokio::test]
    async fn cancellation_stops_the_wait() {
        let cancel = CancellationToken::new();
        cancel.cancel();
        let slow = WaitSchedule {
            give_up_after: Duration::from_secs(60),
            ..FAST
        };
        let result =
            wait_until_ready("test", || async { Ok::<bool, ()>(false) }, slow, &cancel).await;
        assert_eq!(result, Ok(Readiness::Cancelled));
    }
}
