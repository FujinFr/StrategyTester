//! When each new token is judged.
//!
//! ```text
//!  created ──── first ──── first + every ──── … ──── last one before the end of the window: final
//!                 └─ too young before: the filters ask for one minute of life
//! ```
//!
//! A token leaves the list when its final verdict is asked. Its history is lent with each verdict,
//! and must be given back for the next one.

use std::collections::HashMap;

use memecoin_core::{CurveState, Measured, Wallet};

use super::History;

/// A token that has just been launched on Pump.fun.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewToken {
    pub mint: String,
    /// Address of its bonding curve.
    pub curve: String,
    pub creator: Wallet,
    /// Unix seconds.
    pub created_at: u64,
    /// As announced at the creation; `None` when the event did not say.
    pub is_mayhem: Option<bool>,
}

/// Every duration is in seconds.
#[derive(Debug, Clone, Copy)]
pub struct Schedule {
    /// Age of the first verdict.
    pub first: u64,
    /// Between two verdicts.
    pub every: u64,
    /// Age after which a token is not judged any more.
    pub window: u64,
}

/// A verdict to give now.
#[derive(Debug, Clone)]
pub struct Due {
    pub token: NewToken,
    pub curve: Option<Measured<CurveState>>,
    pub history: History,
    pub is_final: bool,
}

#[derive(Debug)]
struct Watched {
    token: NewToken,
    curve: Option<Measured<CurveState>>,
    /// `None` while it is lent.
    history: Option<History>,
    next: u64,
}

#[derive(Debug)]
pub struct Watchlist {
    schedule: Schedule,
    capacity: usize,
    tokens: HashMap<String, Watched>,
}

impl Watchlist {
    pub fn new(schedule: Schedule, capacity: usize) -> Self {
        Self {
            schedule,
            capacity,
            tokens: HashMap::new(),
        }
    }

    /// `false` when the list is full: the token gets no verdict.
    pub fn add(&mut self, token: NewToken) -> bool {
        if self.tokens.len() >= self.capacity {
            return false;
        }
        let first: u64 = self.schedule.first.min(self.schedule.window);
        let watched = Watched {
            next: token.created_at.saturating_add(first),
            curve: None,
            history: Some(History::default()),
            token,
        };
        self.tokens.insert(watched.token.mint.clone(), watched);
        true
    }

    /// Keeps the latest state of a curve. Unknown tokens are ignored.
    pub fn update_curve(&mut self, mint: &str, curve: Measured<CurveState>) {
        if let Some(watched) = self.tokens.get_mut(mint) {
            watched.curve = Some(curve);
        }
    }

    /// The verdicts to give at `now` (Unix seconds).
    pub fn take_due(&mut self, now: u64) -> Vec<Due> {
        let schedule = self.schedule;
        let mut due: Vec<Due> = Vec::new();
        self.tokens.retain(|_, watched| {
            if now < watched.next {
                return true;
            }
            let end: u64 = watched.token.created_at.saturating_add(schedule.window);
            let Some(history) = watched.history.take() else {
                // The verdict before is still being given, or it crashed: not waited for endlessly.
                return now <= end.saturating_add(schedule.every);
            };
            // Counted from the planned time: a late verdict must not push the next one past the end.
            watched.next = watched.next.saturating_add(schedule.every).max(now);
            let is_final: bool = watched.next > end;
            due.push(Due {
                token: watched.token.clone(),
                curve: watched.curve,
                history,
                is_final,
            });
            !is_final
        });
        due
    }

    /// The end of a verdict. Nothing to do after the final one.
    pub fn give_back(&mut self, mint: &str, history: History) {
        if let Some(watched) = self.tokens.get_mut(mint) {
            watched.history = Some(history);
        }
    }

    pub fn len(&self) -> usize {
        self.tokens.len()
    }

    pub fn is_empty(&self) -> bool {
        self.tokens.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCHEDULE: Schedule = Schedule {
        first: 70,
        every: 60,
        window: 190,
    };

    fn token(mint: &str) -> NewToken {
        NewToken {
            mint: mint.into(),
            curve: "C".into(),
            creator: [0; 32],
            created_at: 1_000,
            is_mayhem: Some(false),
        }
    }

    #[test]
    fn a_token_is_judged_three_times_in_190_seconds() {
        let mut list = Watchlist::new(SCHEDULE, 10);
        assert!(list.add(token("A")));
        assert!(list.take_due(1_069).is_empty());
        for (now, is_final) in [(1_070, false), (1_130, false), (1_190, true)] {
            let [due] = &list.take_due(now)[..] else {
                panic!("one verdict at {now}")
            };
            assert_eq!(due.is_final, is_final, "at {now}");
            list.give_back("A", History::default());
        }
        assert!(list.is_empty());
    }

    #[test]
    fn late_verdicts_do_not_cost_the_last_one() {
        let mut list = Watchlist::new(SCHEDULE, 10);
        list.add(token("A"));
        for (now, is_final) in [(1_071, false), (1_131, false), (1_191, true)] {
            assert_eq!(list.take_due(now)[0].is_final, is_final, "at {now}");
            list.give_back("A", History::default());
        }
    }

    #[test]
    fn a_verdict_being_given_is_not_asked_twice() {
        let mut list = Watchlist::new(SCHEDULE, 10);
        list.add(token("A"));
        assert_eq!(list.take_due(1_070).len(), 1);
        assert!(list.take_due(1_131).is_empty(), "the history is lent");
        list.give_back("A", History::default());
        assert_eq!(list.take_due(1_132).len(), 1);
    }

    #[test]
    fn a_history_never_given_back_does_not_keep_the_token_forever() {
        let mut list = Watchlist::new(SCHEDULE, 10);
        list.add(token("A"));
        assert_eq!(list.take_due(1_070).len(), 1);
        assert!(list.take_due(1_250).is_empty() && list.len() == 1);
        assert!(list.take_due(1_251).is_empty() && list.is_empty());
    }

    #[test]
    fn a_window_shorter_than_the_first_age_gives_one_final_verdict() {
        let short = Schedule {
            window: 30,
            ..SCHEDULE
        };
        let mut list = Watchlist::new(short, 10);
        list.add(token("A"));
        assert!(list.take_due(1_030)[0].is_final);
    }

    #[test]
    fn a_full_list_refuses_a_token() {
        let mut list = Watchlist::new(SCHEDULE, 1);
        assert!(list.add(token("A")));
        assert!(!list.add(token("B")));
        assert_eq!(list.len(), 1);
    }
}
