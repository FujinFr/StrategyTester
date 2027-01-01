//! Follow-up of each new token's bonding curve during its observation window (ADR-018, wave W3b).
//!
//! Pure state machine: no socket, no clock, no database. The driver (W5) feeds it events with the
//! current time and carries out the [`Action`]s it returns.
//!
//! ```text
//!            start ──► Pending(request) ──ack──► Active(subscription) ──► Write … ──► gone
//!                         │                         │   (complete, non-SOL quote, foreign owner,
//!                         │                         │    deadline reached → Unsubscribe)
//!   disconnected ──► every entry Offline ──connected──► Pending again (non-expired entries only)
//! ```
//!
//! One deadline per token, set at `start` and only ever pushed back (`extend`): the degraded budget mode
//! only shortens the window of tokens started after it. Read-only: the only requests are account (un)subscriptions.
//!
//! Solana only sends changes: a subscription gives no first state, and a curve nobody trades says
//! nothing. Its last state is written again while the connection is proven alive (ADR-023).
//!
//! A refused subscription ends the follow-up when the server says its parameters are invalid, and
//! is otherwise retried at once, a few times (`MAX_SUBSCRIBE_RETRIES`), before giving up.

use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap};
use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use memecoin_core::CurveState;

use crate::integrations::pumpfun::{DecodedCurve, PUMP_PROGRAM_ID, decode_bonding_curve};
use crate::integrations::solana_pubsub::AccountUpdate;

/// JSON-RPC "Invalid params" (seen live on 2026-12-17: "Invalid pubkey provided"): retrying the
/// same request can only fail again, so the token is dropped. Any other error code is transient.
const INVALID_PARAMS: i64 = -32602;

/// Resubscriptions tried per token after a transient error, before the token is dropped.
const MAX_SUBSCRIBE_RETRIES: u8 = 2;

/// Default age at which a state is written again by [`Tracker::repeat_quiet`]. With the longest silence of a
/// live connection (`PING_EVERY` + `PONG_TIMEOUT`), it must stay under the age at which the paper
/// simulation refuses a curve (`PaperConfig::max_curve_age_secs`).
pub const REPEAT_AFTER: Duration = Duration::from_secs(30);

/// [`Tracker::repeat_quiet`] runs on every frame, but looks at the tokens this often at most.
const REPEAT_CHECK_EVERY: Duration = Duration::from_secs(1);

/// What the driver must do after a tracker call. A call returns its actions in the order to carry
/// them out: a `Write` always comes before the `Unsubscribe` that ends the same token.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// Send `accountSubscribe` for the curve `address`, with this JSON-RPC id.
    Subscribe { request_id: u64, address: String },
    /// Send `accountUnsubscribe` for `subscription`, with this JSON-RPC id.
    Unsubscribe { request_id: u64, subscription: u64 },
    /// Store this snapshot in `curvesnapshots`.
    Write(Snapshot),
}

/// One state of a curve worth storing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Snapshot {
    pub mint: String,
    pub slot: u64,
    /// Reception time of the notification: Solana gives a slot, not a time.
    pub captured_at: DateTime<Utc>,
    pub state: CurveState,
    /// Nothing moved: the last state again, dated from a later frame of the same connection.
    pub is_repeat: bool,
}

/// Counters for the periodic summary log (W6). They only grow.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct TrackerStats {
    pub started: u64,
    pub already_tracked: u64,
    pub over_capacity: u64,
    /// Subscription refused for good: invalid parameters, or still failing after the retries.
    pub subscribe_refused: u64,
    /// Subscription sent again after a transient error.
    pub subscribe_retried: u64,
    pub written: u64,
    /// States written again because their curve was quiet; not counted in `written`.
    pub repeated: u64,
    /// More time asked for a token no longer followed.
    pub extend_missed: u64,
    /// Notification carrying the same state as the last one written.
    pub unchanged: u64,
    /// Slot older than the last one written.
    pub stale: u64,
    pub decode_errors: u64,
    /// Frame of a subscription that is neither active nor being closed: an anomaly.
    pub unknown_subscription: u64,
    /// Frame of a subscription we already asked to close, still in flight: expected, harmless.
    pub after_unsubscribe: u64,
    pub expired: u64,
    pub completed: u64,
    /// Followed tokens dropped by [`Tracker::shutdown`] (the process is stopping).
    pub shut_down: u64,
    /// Curve quoted in something else than SOL (USDC…): never priced, never written.
    pub other_quote: u64,
    /// Account no longer owned by the Pump.fun program (closed, for instance).
    pub foreign_owner: u64,
}

/// Where an entry stands with the websocket.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Link {
    /// `accountSubscribe` sent with this request id, no answer yet.
    Pending(u64),
    /// Subscribed: notifications carry this subscription id.
    Active(u64),
    /// No connection: subscribed again on the next `on_connected`.
    Offline,
}

struct Entry {
    address: String,
    deadline: Instant,
    link: Link,
    /// Resubscriptions already sent after a transient error.
    retries: u8,
    /// Last state written, with its slot: filters repeats and late frames.
    last: Option<(u64, CurveState)>,
    /// `last` is the state of the curve now, as far as this connection tells. `false` after a cut
    /// (changes may have been missed) or an unreadable change, until the next readable one.
    is_current: bool,
    /// When `last` was last written, repeats included.
    written_at: Option<Instant>,
    /// `captured_at` of the last snapshot written: the next one is strictly later, to the
    /// millisecond, because the store keys a snapshot on `{ token, capturedAt }` at that precision.
    last_captured: Option<DateTime<Utc>>,
}

impl Entry {
    /// The state to write again at `now`, if it is still the right one and old enough.
    fn quiet_state(&self, now: Instant, repeat_after: Duration) -> Option<(u64, CurveState)> {
        let is_due: bool = self
            .written_at
            .is_some_and(|at| now.saturating_duration_since(at) >= repeat_after);
        if !is_due || !self.is_current || self.deadline <= now {
            return None;
        }
        self.last
    }

    /// Notes a write and returns its `captured_at`: two states received within the same
    /// millisecond (a burst after a stall) would share a key, and the store would drop the second
    /// as a duplicate.
    fn mark_written(&mut self, now: Instant, captured_at: DateTime<Utc>) -> DateTime<Utc> {
        let captured_at: DateTime<Utc> = match self.last_captured {
            Some(previous) if captured_at.timestamp_millis() <= previous.timestamp_millis() => {
                previous + chrono::Duration::milliseconds(1)
            }
            _ => captured_at,
        };
        self.written_at = Some(now);
        self.last_captured = Some(captured_at);
        captured_at
    }
}

/// Why a follow-up ends.
#[derive(Debug, Clone, Copy)]
enum End {
    Expired,
    Completed,
    OtherQuote,
    ForeignOwner,
    SubscribeRefused,
    Shutdown,
}

pub struct Tracker {
    max_live: usize,
    repeat_after: Duration,
    connected: bool,
    last_request_id: u64,
    /// Followed tokens, by mint.
    entries: HashMap<String, Entry>,
    /// Active subscription id → mint.
    by_subscription: HashMap<u64, String>,
    /// Pending subscribe request id → mint. An entry is removed at the ack, at the error, or at
    /// the disconnection. It outlives the token's own entry, so that a late ack is unsubscribed
    /// at once instead of leaking a subscription.
    by_request: HashMap<u64, String>,
    /// Unsubscribe request id → subscription, until its ack: frames of that subscription may
    /// still arrive meanwhile and are not anomalies. Emptied on disconnection.
    closing: HashMap<u64, u64>,
    /// Earliest deadline first. Entries ended early or extended leave a stale item, skipped when popped.
    deadlines: BinaryHeap<Reverse<(Instant, String)>>,
    /// Before this instant, [`Self::repeat_quiet`] does nothing.
    next_repeat_check: Option<Instant>,
    stats: TrackerStats,
}

impl Tracker {
    /// `max_live`: most tokens followed at once. `repeat_after`: see [`REPEAT_AFTER`]. Starts
    /// disconnected.
    pub fn new(max_live: usize, repeat_after: Duration) -> Self {
        Self {
            max_live,
            repeat_after,
            connected: false,
            last_request_id: 0,
            entries: HashMap::new(),
            by_subscription: HashMap::new(),
            by_request: HashMap::new(),
            closing: HashMap::new(),
            deadlines: BinaryHeap::new(),
            next_repeat_check: None,
            stats: TrackerStats::default(),
        }
    }

    pub fn live(&self) -> usize {
        self.entries.len()
    }

    pub fn stats(&self) -> TrackerStats {
        self.stats
    }

    /// When the driver should call [`Self::on_tick`] next. May be early (stale item), never late.
    pub fn next_deadline(&self) -> Option<Instant> {
        self.deadlines
            .peek()
            .map(|Reverse((deadline, _))| *deadline)
    }

    /// Follows a new token for `window` (chosen by the caller from the budget mode).
    /// `None` when the token is already followed, the tracker is full, the window overflows, or no
    /// connection is up (it is then subscribed by the next [`Self::on_connected`]).
    /// A replayed creation event does not restart a token: the driver only calls `start` on
    /// `RecordOutcome::Inserted` (ingestion is idempotent per mint).
    pub fn start(
        &mut self,
        mint: &str,
        address: &str,
        now: Instant,
        window: Duration,
    ) -> Option<Action> {
        if self.entries.contains_key(mint) {
            self.stats.already_tracked += 1;
            return None;
        }
        if self.entries.len() >= self.max_live {
            self.stats.over_capacity += 1;
            return None;
        }
        // The window is at most one day (settings), so this only guards against a wrong caller.
        let deadline = now.checked_add(window)?;
        self.stats.started += 1;
        self.deadlines.push(Reverse((deadline, mint.to_owned())));
        let entry = Entry {
            address: address.to_owned(),
            deadline,
            link: Link::Offline,
            retries: 0,
            last: None,
            is_current: false,
            written_at: None,
            last_captured: None,
        };
        self.entries.insert(mint.to_owned(), entry);
        if !self.connected {
            return None;
        }
        self.subscribe(mint)
    }

    /// Follows `mint` until `now + during` at least. `false` for a token not followed: its last state is
    /// gone, and following it again would give none before its next trade.
    pub fn extend(&mut self, mint: &str, now: Instant, during: Duration) -> bool {
        let Some(deadline) = now.checked_add(during) else {
            return false;
        };
        let Some(entry) = self.entries.get_mut(mint) else {
            self.stats.extend_missed += 1;
            return false;
        };
        if deadline > entry.deadline {
            entry.deadline = deadline;
            self.deadlines.push(Reverse((deadline, mint.to_owned())));
        }
        true
    }

    /// Answer to a subscribe request. Returns an `Unsubscribe` when the token ended meanwhile.
    pub fn on_subscribe_ack(
        &mut self,
        request_id: u64,
        subscription: u64,
        now: Instant,
    ) -> Option<Action> {
        // Unknown id: a request of a dead connection (unsubscribe acks never come here).
        let mint = self.by_request.remove(&request_id)?;
        let Some(entry) = self
            .entries
            .get_mut(&mint)
            .filter(|e| e.link == Link::Pending(request_id))
        else {
            // The token ended or was restarted meanwhile: this subscription is orphaned.
            return Some(self.unsubscribe(subscription));
        };
        if entry.deadline <= now {
            self.end(&mint, End::Expired);
            return Some(self.unsubscribe(subscription));
        }
        entry.link = Link::Active(subscription);
        self.by_subscription.insert(subscription, mint);
        None
    }

    /// Answer to an unsubscribe request: its subscription cannot send frames any more.
    pub fn on_unsubscribe_ack(&mut self, request_id: u64) {
        self.closing.remove(&request_id);
    }

    /// The server refused a request, with JSON-RPC error `code`. A refused unsubscribe is
    /// forgotten. A refused subscription is sent again (new id) after a transient error, at most
    /// `MAX_SUBSCRIBE_RETRIES` times; otherwise the follow-up of its token ends.
    pub fn on_request_error(&mut self, request_id: u64, code: i64) -> Option<Action> {
        if self.closing.remove(&request_id).is_some() {
            return None;
        }
        let mint = self.by_request.remove(&request_id)?;
        let entry = self
            .entries
            .get_mut(&mint)
            .filter(|e| e.link == Link::Pending(request_id))?;
        if code == INVALID_PARAMS || entry.retries >= MAX_SUBSCRIBE_RETRIES {
            return self.end(&mint, End::SubscribeRefused);
        }
        entry.retries += 1;
        self.stats.subscribe_retried += 1;
        self.subscribe(&mint)
    }

    /// New state of a subscribed curve, received at `now` (monotonic) / `captured_at` (wall clock).
    pub fn on_account(
        &mut self,
        update: &AccountUpdate,
        now: Instant,
        captured_at: DateTime<Utc>,
    ) -> Vec<Action> {
        let Some(mint) = self.by_subscription.get(&update.subscription).cloned() else {
            self.count_unrouted(update.subscription);
            return Vec::new();
        };
        let Some(entry) = self.entries.get_mut(&mint) else {
            // Cannot happen: an entry leaves `by_subscription` when it ends. Heal and ignore.
            self.by_subscription.remove(&update.subscription);
            self.count_unrouted(update.subscription);
            return Vec::new();
        };
        if entry.deadline <= now {
            return self.end(&mint, End::Expired).into_iter().collect();
        }
        if update.owner != PUMP_PROGRAM_ID {
            return self.end(&mint, End::ForeignOwner).into_iter().collect();
        }
        let state = match decode_bonding_curve(&update.data) {
            Ok(DecodedCurve::Sol(state)) => state,
            Ok(DecodedCurve::OtherQuote) => {
                return self.end(&mint, End::OtherQuote).into_iter().collect();
            }
            Err(_) => {
                // The curve did change, into something unknown.
                entry.is_current = false;
                self.stats.decode_errors += 1;
                return Vec::new();
            }
        };
        if entry.last.is_some_and(|(slot, _)| update.slot < slot) {
            self.stats.stale += 1;
            return Vec::new();
        }
        entry.is_current = true;
        if entry.last.is_some_and(|(_, last)| state == last) {
            self.stats.unchanged += 1;
            return Vec::new();
        }
        entry.last = Some((update.slot, state));
        self.stats.written += 1;
        let mut actions = vec![Action::Write(Snapshot {
            mint: mint.clone(),
            slot: update.slot,
            captured_at: entry.mark_written(now, captured_at),
            state,
            is_repeat: false,
        })];
        if state.complete {
            actions.extend(self.end(&mint, End::Completed));
        }
        actions
    }

    /// Writes again the last state of every curve not written for `repeat_after`.
    ///
    /// To be called when a frame was just received, whatever it holds, with its reception time: the
    /// frame proves that the connection is alive, so a change made earlier would have come before
    /// it. Called on a timer instead, it would invent states during a cut nobody has noticed yet.
    pub fn repeat_quiet(&mut self, now: Instant, captured_at: DateTime<Utc>) -> Vec<Action> {
        if self.next_repeat_check.is_some_and(|next| now < next) {
            return Vec::new();
        }
        self.next_repeat_check = now.checked_add(REPEAT_CHECK_EVERY);
        let mut repeats: Vec<Action> = Vec::new();
        for (mint, entry) in &mut self.entries {
            let Some((slot, state)) = entry.quiet_state(now, self.repeat_after) else {
                continue;
            };
            self.stats.repeated += 1;
            repeats.push(Action::Write(Snapshot {
                mint: mint.clone(),
                slot,
                captured_at: entry.mark_written(now, captured_at),
                state,
                is_repeat: true,
            }));
        }
        repeats
    }

    /// Ends every follow-up whose deadline is `<= now`.
    pub fn on_tick(&mut self, now: Instant) -> Vec<Action> {
        let mut actions = Vec::new();
        while self
            .deadlines
            .peek()
            .is_some_and(|Reverse((deadline, _))| *deadline <= now)
        {
            let Some(Reverse((deadline, mint))) = self.deadlines.pop() else {
                break;
            };
            // Skip the stale item of a token that already ended, or was given more time.
            if self
                .entries
                .get(&mint)
                .is_some_and(|e| e.deadline == deadline)
            {
                actions.extend(self.end(&mint, End::Expired));
            }
        }
        actions
    }

    /// The websocket is gone: its subscription and request ids mean nothing any more.
    pub fn on_disconnected(&mut self) {
        self.connected = false;
        self.by_subscription.clear();
        self.by_request.clear();
        self.closing.clear();
        for entry in self.entries.values_mut() {
            entry.link = Link::Offline;
            entry.is_current = false;
        }
    }

    /// A websocket is up: expired tokens are dropped, the others subscribed again (sorted by mint,
    /// so the order is reproducible).
    pub fn on_connected(&mut self, now: Instant) -> Vec<Action> {
        self.connected = true;
        let mut actions = self.on_tick(now);
        let mut offline: Vec<String> = self
            .entries
            .iter()
            .filter(|(_, e)| e.link == Link::Offline)
            .map(|(mint, _)| mint.clone())
            .collect();
        offline.sort_unstable();
        actions.extend(offline.iter().filter_map(|mint| self.subscribe(mint)));
        actions
    }

    /// The process is stopping: every token is forgotten, and every live subscription gets its
    /// `Unsubscribe` (sorted by mint, so the order is reproducible). A token whose subscription is
    /// not acknowledged yet has nothing to close: the server drops it with the connection. The
    /// tracker is left empty and disconnected.
    pub fn shutdown(&mut self) -> Vec<Action> {
        let mut mints: Vec<String> = self.entries.keys().cloned().collect();
        mints.sort_unstable();
        self.deadlines.clear();
        self.by_request.clear();
        self.connected = false;
        mints
            .iter()
            .filter_map(|mint| self.end(mint, End::Shutdown))
            .collect()
    }

    /// Marks `mint` pending and builds its subscribe request. `None` if `mint` is not followed.
    fn subscribe(&mut self, mint: &str) -> Option<Action> {
        let request_id = self.next_request_id();
        let entry = self.entries.get_mut(mint)?;
        entry.link = Link::Pending(request_id);
        self.by_request.insert(request_id, mint.to_owned());
        Some(Action::Subscribe {
            request_id,
            address: entry.address.clone(),
        })
    }

    fn unsubscribe(&mut self, subscription: u64) -> Action {
        let request_id = self.next_request_id();
        self.closing.insert(request_id, subscription);
        Action::Unsubscribe {
            request_id,
            subscription,
        }
    }

    /// A frame of a subscription no entry listens to: expected while its unsubscribe is in
    /// flight, an anomaly otherwise.
    fn count_unrouted(&mut self, subscription: u64) {
        if self
            .closing
            .values()
            .any(|closing| *closing == subscription)
        {
            self.stats.after_unsubscribe += 1;
        } else {
            self.stats.unknown_subscription += 1;
        }
    }

    /// Removes `mint` and counts why. Only an active subscription needs an `Unsubscribe`: a
    /// pending one is unsubscribed when its ack arrives, an offline one no longer exists.
    fn end(&mut self, mint: &str, why: End) -> Option<Action> {
        let entry = self.entries.remove(mint)?;
        let counter = match why {
            End::Expired => &mut self.stats.expired,
            End::Completed => &mut self.stats.completed,
            End::OtherQuote => &mut self.stats.other_quote,
            End::ForeignOwner => &mut self.stats.foreign_owner,
            End::SubscribeRefused => &mut self.stats.subscribe_refused,
            End::Shutdown => &mut self.stats.shut_down,
        };
        *counter += 1;
        let Link::Active(subscription) = entry.link else {
            return None;
        };
        self.by_subscription.remove(&subscription);
        Some(self.unsubscribe(subscription))
    }

    /// Ids start at 1 and never repeat within a process (2^64 requests will not happen).
    fn next_request_id(&mut self) -> u64 {
        self.last_request_id = self.last_request_id.wrapping_add(1);
        self.last_request_id
    }
}

#[cfg(test)]
#[path = "curve_tracker_tests.rs"]
mod tests;
