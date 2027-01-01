//! Tells the operator, on Telegram, what is worth looking at.
//!
//! ```text
//!  analysis: a token approved for the first time ──┐
//!                                                  ├─► AlertSender ──► run_alerts ──► Telegram
//!  wallets: a purchase just recorded ──────────────┘   never waits     one at a time
//! ```
//!
//! An alert lives in memory only: a stop loses those that wait. The purchases are in the
//! database all the same, and so are the verdicts when their writing succeeds.

use std::time::Duration;

use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use tracing::{debug, warn};

use super::lossy_queue::{LossySender, lossy_queue};
use crate::integrations::telegram::{MessageFailure, Messenger};
use crate::services::Alert;
use crate::utils::time::unix_now;

/// At one every 3 s, 200 alerts leave before they are too old: a longer queue would be useless.
pub const ALERT_QUEUE: usize = 256;
/// Telegram allows 20 messages a minute in a group.
const BETWEEN_ALERTS: Duration = Duration::from_secs(3);
/// Past this age, an alert is no news: a new token has had its time, and a purchase read after an outage too.
const MAX_ALERT_AGE_SECS: u64 = 10 * 60;
const SEND_ATTEMPTS: u32 = 5;
const FIRST_WAIT: Duration = Duration::from_secs(1);

/// Hands alerts over without ever waiting for Telegram.
pub type AlertSender = LossySender<Alert>;

pub fn alert_channel(capacity: usize) -> (AlertSender, mpsc::Receiver<Alert>) {
    lossy_queue("alert", capacity)
}

/// Runs until `cancel`, or until nobody can send an alert any more.
pub async fn run_alerts(
    messenger: impl Messenger,
    mut alerts: mpsc::Receiver<Alert>,
    cancel: &CancellationToken,
) {
    let work = async {
        while let Some(alert) = alerts.recv().await {
            if is_too_old(&alert) {
                debug!("alert too old: not sent");
                continue;
            }
            deliver(&messenger, &alert).await;
            tokio::time::sleep(BETWEEN_ALERTS).await;
        }
    };
    tokio::select! {
        () = cancel.cancelled() => {}
        () = work => {}
    }
}

/// A message whose answer is lost is sent again: twice is better than never.
async fn deliver(messenger: &impl Messenger, alert: &Alert) {
    let mut wait: Duration = FIRST_WAIT;
    for attempt in 1..=SEND_ATTEMPTS {
        match messenger.send(&alert.text).await {
            Ok(()) => return,
            Err(e) if e.is_refusal() => {
                warn!(error = %e, "alert refused: check TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID");
                return;
            }
            // obeyed in full, even after the last try: the next alert would be refused just the same
            Err(MessageFailure::TooMany(asked)) => {
                warn!(wait = ?asked, "Telegram asks to slow down");
                tokio::time::sleep(asked).await;
            }
            Err(e) => {
                warn!(error = %e, attempt, "alert not sent");
                if attempt < SEND_ATTEMPTS {
                    tokio::time::sleep(wait).await;
                    wait *= 2;
                }
            }
        }
        if is_too_old(alert) {
            break;
        }
    }
    warn!("alert given up");
}

fn is_too_old(alert: &Alert) -> bool {
    unix_now().saturating_sub(alert.at) > MAX_ALERT_AGE_SECS
}

#[cfg(test)]
mod tests {
    use std::collections::VecDeque;
    use std::sync::{Arc, Mutex};

    use tokio::time::Instant;

    use super::*;

    /// Gives its failures in turn, then accepts; notes what was accepted, and when each try came.
    #[derive(Clone, Default)]
    struct FakeTelegram {
        failures: Arc<Mutex<VecDeque<MessageFailure>>>,
        received: Arc<Mutex<Vec<String>>>,
        tries: Arc<Mutex<Vec<Instant>>>,
    }

    impl Messenger for FakeTelegram {
        async fn send(&self, text: &str) -> Result<(), MessageFailure> {
            self.tries.lock().unwrap().push(Instant::now());
            if let Some(failure) = self.failures.lock().unwrap().pop_front() {
                return Err(failure);
            }
            self.received.lock().unwrap().push(text.to_owned());
            Ok(())
        }
    }

    fn status(status: u16) -> MessageFailure {
        let why = String::new();
        MessageFailure::Status { status, why }
    }

    fn alert(text: &str, age_secs: u64) -> Alert {
        Alert {
            at: unix_now() - age_secs,
            text: text.to_owned(),
        }
    }

    /// What Telegram accepted of `alerts`, and the seconds between its tries.
    async fn sent(
        failures: impl IntoIterator<Item = MessageFailure>,
        alerts: Vec<Alert>,
    ) -> (Vec<String>, Vec<u64>) {
        let telegram = FakeTelegram::default();
        telegram.failures.lock().unwrap().extend(failures);
        let (sender, queue) = alert_channel(8);
        for alert in alerts {
            assert!(sender.send(alert));
        }
        drop(sender);
        run_alerts(telegram.clone(), queue, &CancellationToken::new()).await;
        let tries = telegram.tries.lock().unwrap();
        let waits = tries.windows(2).map(|pair| (pair[1] - pair[0]).as_secs());
        let received = telegram.received.lock().unwrap().clone();
        (received, waits.collect())
    }

    #[tokio::test(start_paused = true)]
    async fn alerts_leave_one_by_one_and_not_too_fast() {
        let (received, waits) = sent([], vec![alert("a", 0), alert("b", 0)]).await;
        assert_eq!(received, ["a", "b"]);
        assert_eq!(waits, [3]);
    }

    #[tokio::test(start_paused = true)]
    async fn an_old_alert_is_not_sent() {
        let old = alert("old", MAX_ALERT_AGE_SECS + 5);
        let (received, _) = sent([], vec![old, alert("new", 0)]).await;
        assert_eq!(received, ["new"]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_failure_is_tried_again_after_the_wait_telegram_asks_for() {
        let failures = [
            status(502),
            MessageFailure::TooMany(Duration::from_secs(40)),
            status(500),
        ];
        let (received, waits) = sent(failures, vec![alert("a", 0)]).await;
        assert_eq!(received, ["a"]);
        assert_eq!(waits, [1, 40, 2]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_refusal_is_not_repeated_and_the_next_alert_still_leaves() {
        let (received, waits) = sent([status(403)], vec![alert("a", 0), alert("b", 0)]).await;
        assert_eq!(received, ["b"]);
        assert_eq!(waits, [3]);
    }

    #[tokio::test(start_paused = true)]
    async fn an_alert_given_up_does_not_hold_the_next_one() {
        let endless = (0..SEND_ATTEMPTS).map(|_| status(500));
        let (received, waits) = sent(endless, vec![alert("a", 0), alert("b", 0)]).await;
        assert_eq!(received, ["b"]);
        assert_eq!(waits, [1, 2, 4, 8, 3]);
    }

    #[test]
    fn a_full_queue_loses_the_alert_and_says_so() {
        let (sender, _queue) = alert_channel(1);
        assert!(sender.send(alert("a", 0)));
        assert!(!sender.send(alert("b", 0)));
    }
}
