//! When to ping a websocket, and when to call it dead.
//!
//! ```text
//!  every ───────────► Ping sent ──(any frame, pong or data)──► alive, next ping at its hour
//!                         └──────(nothing for `answer_within`)──► Dead
//! ```
//!
//! A connection cut without a Close frame (sleeping laptop, dropped NAT entry) stays "open" for
//! minutes on our side: without the ping, the first minutes of new tokens would be missed in
//! silence. The ping also keeps Helius from closing a quiet connection (10 min of inactivity).

use std::time::{Duration, Instant};

/// What to do once [`Heartbeat::deadline`] is reached.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Beat {
    /// Send a ping.
    Ping,
    /// The last ping was never answered: drop the connection.
    Dead,
}

/// One per connection.
#[derive(Debug)]
pub struct Heartbeat {
    every: Duration,
    answer_within: Duration,
    next_ping: Instant,
    /// Set while a ping waits for its answer.
    answer_due: Option<Instant>,
}

impl Heartbeat {
    pub fn new(every: Duration, answer_within: Duration, now: Instant) -> Self {
        Self {
            every,
            answer_within,
            next_ping: now + every,
            answer_due: None,
        }
    }

    /// When [`Self::on_deadline`] must be called next.
    pub fn deadline(&self) -> Instant {
        self.answer_due.unwrap_or(self.next_ping)
    }

    /// Something was received: whatever it is, the peer is alive.
    pub fn on_frame(&mut self) {
        self.answer_due = None;
    }

    /// The deadline is reached.
    pub fn on_deadline(&mut self, now: Instant) -> Beat {
        if self.answer_due.is_some() {
            return Beat::Dead;
        }
        self.next_ping = now + self.every;
        self.answer_due = Some(now + self.answer_within);
        Beat::Ping
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EVERY: Duration = Duration::from_secs(45);
    const ANSWER: Duration = Duration::from_secs(10);

    #[test]
    fn the_first_ping_is_due_after_one_period() {
        let start = Instant::now();
        let mut heartbeat = Heartbeat::new(EVERY, ANSWER, start);
        assert_eq!(heartbeat.deadline(), start + EVERY);
        assert_eq!(heartbeat.on_deadline(start + EVERY), Beat::Ping);
    }

    #[test]
    fn a_ping_without_any_answer_means_dead() {
        let start = Instant::now();
        let mut heartbeat = Heartbeat::new(EVERY, ANSWER, start);
        let pinged = start + EVERY;
        heartbeat.on_deadline(pinged);
        assert_eq!(heartbeat.deadline(), pinged + ANSWER);
        assert_eq!(heartbeat.on_deadline(pinged + ANSWER), Beat::Dead);
    }

    #[test]
    fn an_answer_brings_back_the_normal_period() {
        let start = Instant::now();
        let mut heartbeat = Heartbeat::new(EVERY, ANSWER, start);
        let pinged = start + EVERY;
        heartbeat.on_deadline(pinged);
        heartbeat.on_frame();
        assert_eq!(heartbeat.deadline(), pinged + EVERY);
        assert_eq!(heartbeat.on_deadline(pinged + EVERY), Beat::Ping);
    }

    #[test]
    fn a_frame_between_two_pings_does_not_postpone_the_next_one() {
        // Our own silence counts too: the server closes a client that never sends anything.
        let start = Instant::now();
        let mut heartbeat = Heartbeat::new(EVERY, ANSWER, start);
        heartbeat.on_frame();
        assert_eq!(heartbeat.deadline(), start + EVERY);
    }
}
