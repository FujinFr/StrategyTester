//! The curve feed (ADR-018): one Helius websocket that carries out the [`Tracker`]'s actions —
//! subscribe to each new token's bonding curve, route the notifications back to the tracker, hand
//! its snapshots to a separate writer, unsubscribe — and that survives whatever cuts it.
//!
//! ```text
//!  ingestion ──TrackerHandle::start (try_send, never waits)──► requests (mpsc 256)
//!  filtered buys ──TrackerHandle::extend─────────────────────────►─┤
//!    cancel ─►┐                       ┌────────────────────────────┘
//!   request ─►│  select! (biased)     ▼                    Action::Write
//!  deadline ─►├──► Tracker ──────────────────────────────────────────► SnapshotWriter
//!     frame ─►│    (services)  Subscribe / Unsubscribe                 (own task, mpsc 1024)
//!      ping ─►│       │                                                       │
//!   summary ─►┘       ▼                                                       ▼
//!   Helius ws ◄── accountSubscribe / accountUnsubscribe / Ping         `curvesnapshots`
//!        │
//!        └─ bytes received ──► CreditMeter ──► Degraded: shorter window for the next tokens
//!
//!  session ends (closed, error, ping unanswered)
//!        └─► wait (backoff + jitter; requests still taken) ─► connect ─► live tokens subscribed again
//! ```
//!
//! The feed only LISTENS: `accountSubscribe`, `accountUnsubscribe` and pings are all it can send.
//! A slow database never stalls the socket: the writer is its own task, and a full queue loses the
//! newest snapshot (counted, logged) rather than wait.
//!
//! Its state (tracker, meter, counters) outlives the sessions: a reconnection forgets no token, and
//! a token's window keeps running while the connection is down.

use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc::error::TrySendError;
use tokio::sync::{mpsc, oneshot};
use tokio::time::{sleep_until, timeout};
use tokio_tungstenite::tungstenite::{Bytes, Error as SocketError, Message};
use tokio_util::sync::CancellationToken;
use tracing::{debug, error, info, warn};

use super::snapshot_writer::{DRAIN_TIMEOUT, SnapshotWriter, WRITE_TIMEOUT, WriterStats};
use super::socket::{Received, SessionEnd, Socket, close_politely, connect, read};
use crate::config::{Secret, SnapshotSettings, ws_host_for_logs};
use crate::integrations::solana_pubsub::{
    Incoming, MAX_FRAME_BYTES, parse_incoming, subscribe_request, unsubscribe_request,
};
use crate::repositories::SnapshotSink;
use crate::services::{
    Action, Beat, BudgetMode, CreditMeter, Heartbeat, REPEAT_AFTER, Snapshot, Tracker, TrackerStats,
};
use crate::utils::retry::ReconnectWaits;
use crate::utils::text::snippet;

/// Requests waiting for the feed (ingestion → feed). Small: the ingestion rate is a few tokens a
/// second, and a full queue means the feed is down, where waiting would help nobody.
pub const START_QUEUE: usize = 256;
/// Snapshots waiting for the writer (feed → database).
pub const WRITE_QUEUE: usize = 1024;
/// A ping this often. Its answer is what lets a quiet curve be written again (see
/// `REPEAT_AFTER`), and what notices a cut that sends no Close frame.
pub const PING_EVERY: Duration = Duration::from_secs(15);
/// A ping unanswered for this long means the connection is dead.
pub const PONG_TIMEOUT: Duration = Duration::from_secs(10);
/// Longer than a verdict takes (`READING_TIMEOUT` of the analysis, plus its tick).
const LAST_VERDICT_MARGIN: Duration = Duration::from_secs(30);
/// How often the summary line is logged.
pub const SUMMARY_EVERY: Duration = Duration::from_secs(60);
/// A session at least this long was healthy: the reconnection waits start small again.
const HEALTHY_AFTER: Duration = Duration::from_secs(30);
/// One log line per this many snapshots or follow-up requests lost to a full queue: an outage
/// loses dozens a second.
const LOG_EVERY_DROPS: u64 = 100;
/// Longest a batch of requests may take to be written to the socket.
const SEND_TIMEOUT: Duration = Duration::from_secs(10);
/// Longest wait, at the stop, to send the last unsubscriptions.
const GOODBYE_TIMEOUT: Duration = Duration::from_secs(2);
/// Longest message read. A curve notification is about 600 bytes and the parser refuses frames
/// above [`MAX_FRAME_BYTES`]; this cap is the socket's own, so that a hostile frame is refused
/// before it is buffered whole, and a frame in between is read, counted and ignored.
const MAX_MESSAGE_BYTES: usize = 4 * MAX_FRAME_BYTES;

/// Everything the feed needs. The URL is a [`Secret`]: it carries the Helius API key.
#[derive(Debug, Clone)]
pub struct FeedConfig {
    pub url: Secret,
    /// How long a new token's curve is followed (`SNAPSHOT_WINDOW_SECS`).
    pub window: Duration,
    /// Shorter window given to new tokens while the credits are spent too fast.
    pub degraded_window: Duration,
    /// Helius credits of the plan per month, and the share of them (in %, spread evenly over the
    /// month) above which the feed is degraded.
    pub monthly_credits: u64,
    pub budget_percent: u8,
    /// Most curves followed at once.
    pub max_live: usize,
    /// First reconnection wait, and the ceiling of the growing wait (jitter is added on top).
    pub reconnect_min: Duration,
    pub reconnect_max: Duration,
    /// See [`HEALTHY_AFTER`].
    pub healthy_after: Duration,
    /// See [`REPEAT_AFTER`].
    pub repeat_after: Duration,
    pub ping_every: Duration,
    pub pong_timeout: Duration,
    pub summary_every: Duration,
    pub write_queue: usize,
    pub write_timeout: Duration,
    pub drain_timeout: Duration,
}

impl FeedConfig {
    /// The production values around the operator's settings. The reconnection waits are the ones
    /// of the whole worker (`RECONNECT_MIN_MS`, `RECONNECT_MAX_MS`).
    pub fn from_settings(
        settings: &SnapshotSettings,
        reconnect_min: Duration,
        reconnect_max: Duration,
    ) -> Self {
        Self {
            url: settings.helius_ws_url.clone(),
            window: settings.window,
            degraded_window: settings.degraded_window,
            monthly_credits: settings.monthly_credits,
            budget_percent: settings.budget_percent,
            max_live: settings.max_live,
            reconnect_min,
            reconnect_max,
            healthy_after: HEALTHY_AFTER,
            repeat_after: REPEAT_AFTER,
            ping_every: PING_EVERY,
            pong_timeout: PONG_TIMEOUT,
            summary_every: SUMMARY_EVERY,
            write_queue: WRITE_QUEUE,
            write_timeout: WRITE_TIMEOUT,
            drain_timeout: DRAIN_TIMEOUT,
        }
    }

    /// Follows every token a little past its window, so that the last verdict, given at the end of
    /// the window, can still ask for more time. Not in the degraded mode: there the curve is gone before the
    /// first verdict anyway.
    pub fn past_the_last_verdict(mut self) -> Self {
        self.window += LAST_VERDICT_MARGIN;
        self
    }
}

/// How long an extension waits for the answer of the feed, which may be busy sending.
const EXTEND_TIMEOUT: Duration = Duration::from_secs(5);

/// One new token to follow: its mint (the key of everything) and its bonding-curve address (what
/// the subscription is made on).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartRequest {
    pub mint: String,
    pub address: String,
}

/// What can be asked to the feed.
#[derive(Debug)]
pub enum FollowRequest {
    Start(StartRequest),
    /// Go on for at least `during`, counted from the request. `answer`: is the token still followed?
    Extend {
        mint: String,
        during: Duration,
        answer: oneshot::Sender<bool>,
    },
}

impl FollowRequest {
    fn mint(&self) -> &str {
        match self {
            FollowRequest::Start(StartRequest { mint, .. })
            | FollowRequest::Extend { mint, .. } => mint,
        }
    }
}

/// What the ingestion holds to ask the feed to follow a token. Cloneable; it never waits.
#[derive(Debug, Clone)]
pub struct TrackerHandle {
    sender: mpsc::Sender<FollowRequest>,
    dropped: Arc<AtomicU64>,
}

/// The two ends of the request queue: the handle for the ingestion, the receiver for the feed.
pub fn start_channel(capacity: usize) -> (TrackerHandle, mpsc::Receiver<FollowRequest>) {
    let (sender, receiver) = mpsc::channel(capacity.max(1));
    let handle = TrackerHandle {
        sender,
        dropped: Arc::new(AtomicU64::new(0)),
    };
    (handle, receiver)
}

impl TrackerHandle {
    /// Asks the feed to follow a token. `try_send`: the ingestion never waits for the feed. A full
    /// queue (or a stopped feed) loses the request, counted and logged; the token is still stored.
    pub fn start(&self, request: StartRequest) -> bool {
        self.ask(FollowRequest::Start(request))
    }

    /// Asks the feed to go on with a token for at least `during`, and says whether it will. `false`:
    /// the token is no longer followed, or the feed did not take the request or answer in time.
    pub async fn extend(&self, mint: &str, during: Duration) -> bool {
        let (answer, answered) = oneshot::channel();
        let is_asked: bool = self.ask(FollowRequest::Extend {
            mint: mint.to_owned(),
            during,
            answer,
        });
        is_asked && matches!(timeout(EXTEND_TIMEOUT, answered).await, Ok(Ok(true)))
    }

    fn ask(&self, request: FollowRequest) -> bool {
        let (reason, request) = match self.sender.try_send(request) {
            Ok(()) => return true,
            Err(TrySendError::Full(request)) => ("queue full", request),
            Err(TrySendError::Closed(request)) => ("feed stopped", request),
        };
        let dropped_so_far: u64 = self.dropped.fetch_add(1, Ordering::Relaxed) + 1;
        // The first one, then one line per hundred: a feed that is gone loses every new token.
        if dropped_so_far % LOG_EVERY_DROPS == 1 {
            warn!(mint = %request.mint(), reason, dropped_so_far, "curve follow-up request dropped");
        }
        false
    }

    /// Requests lost so far.
    pub fn dropped(&self) -> u64 {
        self.dropped.load(Ordering::Relaxed)
    }
}

/// What the feed itself counted (the tracker and the writer count their own).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct FeedStats {
    /// Connections made: every one after the first is a reconnection.
    pub connections: u64,
    /// Messages received and their size, whatever they hold. Their ratio is the real size of a
    /// notification, which is what Helius bills.
    pub frames: u64,
    pub bytes: u64,
    /// Frames that were not understood (the session goes on).
    pub unreadable_frames: u64,
    /// Snapshots lost because the writer's queue was full or the writer was gone.
    pub writes_dropped: u64,
}

/// What the feed counted from its start to its stop.
#[derive(Debug)]
pub struct FeedReport {
    pub feed: FeedStats,
    pub tracker: TrackerStats,
    pub writer: WriterStats,
    /// Whole Helius credits used this month, as estimated since the process started.
    pub credits_used: u64,
}

/// Runs until `cancel` is triggered, reconnecting as long as it takes, then empties the writer's
/// queue (within `drain_timeout`). `requests` is the receiving end of [`start_channel`].
pub async fn run_curve_feed<S>(
    config: &FeedConfig,
    sink: Arc<S>,
    requests: mpsc::Receiver<FollowRequest>,
    cancel: &CancellationToken,
) -> FeedReport
where
    S: SnapshotSink + Send + Sync + 'static,
{
    let mut feed = Feed {
        config,
        tracker: Tracker::new(config.max_live, config.repeat_after),
        meter: CreditMeter::new(config.monthly_credits, config.budget_percent),
        requests,
        requests_open: true,
        writer: SnapshotWriter::spawn(sink, config.write_queue, config.write_timeout),
        stats: FeedStats::default(),
        next_summary: Instant::now() + config.summary_every,
    };
    feed.run(cancel).await;
    // Stopped between two sessions: the tokens still followed are counted as shut down too.
    feed.tracker.shutdown();
    let report = FeedReport {
        feed: feed.stats,
        tracker: feed.tracker.stats(),
        writer: feed.writer.finish(config.drain_timeout).await,
        credits_used: feed.meter.used_credits(),
    };
    info!(?report, "curve feed stopped");
    report
}

/// The state of the feed. It outlives the websocket sessions.
struct Feed<'a> {
    config: &'a FeedConfig,
    tracker: Tracker,
    meter: CreditMeter,
    requests: mpsc::Receiver<FollowRequest>,
    /// `false` once every handle is gone: no token will ever be requested again.
    requests_open: bool,
    writer: SnapshotWriter,
    stats: FeedStats,
    next_summary: Instant,
}

/// What a turn of the read loop woke up for.
enum Event {
    Cancelled,
    /// `None`: every handle is gone.
    Request(Option<FollowRequest>),
    Deadline,
    Frame(Option<Result<Message, SocketError>>),
    Heartbeat,
    Summary,
}

impl Feed<'_> {
    /// One session after the other, with a growing wait in between, until `cancel`.
    async fn run(&mut self, cancel: &CancellationToken) {
        let mut waits = ReconnectWaits::new(
            self.config.reconnect_min,
            self.config.reconnect_max,
            self.config.healthy_after,
        );
        loop {
            let started = Instant::now();
            let end: SessionEnd = self.run_session(cancel).await;
            if matches!(end, SessionEnd::Cancelled) {
                return;
            }
            let wait: Duration = waits.after(started.elapsed());
            warn!(
                reason = end.reason(),
                wait_ms = wait.as_millis() as u64,
                live = self.tracker.live(),
                "curve feed disconnected, will reconnect"
            );
            self.wait_offline(wait, cancel).await;
            if cancel.is_cancelled() {
                return;
            }
        }
    }

    /// One connection: connect, serve, then say goodbye (cancelled) or mark every token offline
    /// (any other end).
    async fn run_session(&mut self, cancel: &CancellationToken) -> SessionEnd {
        let mut ws: Socket = match connect(&self.config.url, MAX_MESSAGE_BYTES, cancel).await {
            Ok(ws) => ws,
            Err(end) => return end,
        };
        self.stats.connections += 1;
        info!(
            ws_host = %ws_host_for_logs(&self.config.url),
            connections = self.stats.connections,
            "connected to the curve feed"
        );
        let end = self.serve(&mut ws, cancel).await;
        match end {
            SessionEnd::Cancelled => self.say_goodbye(&mut ws).await,
            SessionEnd::Closed | SessionEnd::Failed(_) => self.tracker.on_disconnected(),
        }
        end
    }

    /// The read loop. `biased;`: the branches are polled in this order, so a stop wins over a flood
    /// of frames, a new token over a deadline, a deadline over the next frame. The summary (rare,
    /// instant) comes before the frames, so that a flood cannot silence it. The heartbeat comes
    /// AFTER the frames: an answer already received but not read yet must not count as missing.
    async fn serve(&mut self, ws: &mut Socket, cancel: &CancellationToken) -> SessionEnd {
        let mut heartbeat = Heartbeat::new(
            self.config.ping_every,
            self.config.pong_timeout,
            Instant::now(),
        );
        // First connection: usually nothing. After a reconnection: the live tokens again.
        let resumed: Vec<Action> = self.tracker.on_connected(Instant::now());
        if let Err(end) = self.send_actions(ws, resumed, cancel).await {
            return end;
        }
        loop {
            let deadline: Option<Instant> = self.tracker.next_deadline();
            let event = tokio::select! {
                biased;
                () = cancel.cancelled() => Event::Cancelled,
                request = self.requests.recv(), if self.requests_open => Event::Request(request),
                () = until(deadline) => Event::Deadline,
                () = until(Some(self.next_summary)) => Event::Summary,
                frame = ws.next() => Event::Frame(frame),
                () = until(Some(heartbeat.deadline())) => Event::Heartbeat,
            };
            let done: Result<(), SessionEnd> = match event {
                Event::Cancelled => Err(SessionEnd::Cancelled),
                Event::Request(request) => {
                    let subscribe: Vec<Action> = self.on_request(request).into_iter().collect();
                    self.send_actions(ws, subscribe, cancel).await
                }
                Event::Deadline => {
                    let expired: Vec<Action> = self.tracker.on_tick(Instant::now());
                    self.send_actions(ws, expired, cancel).await
                }
                Event::Frame(frame) => {
                    heartbeat.on_frame();
                    match self.on_frame(frame) {
                        Ok(actions) => self.send_actions(ws, actions, cancel).await,
                        Err(end) => Err(end),
                    }
                }
                Event::Heartbeat => match heartbeat.on_deadline(Instant::now()) {
                    Beat::Ping => bounded(ws.send(Message::Ping(Bytes::new())), cancel).await,
                    Beat::Dead => Err(SessionEnd::Failed("ping: no answer".to_owned())),
                },
                Event::Summary => {
                    self.log_summary();
                    Ok(())
                }
            };
            if let Err(end) = done {
                return end;
            }
        }
    }

    /// Waits before reconnecting, without going deaf: new tokens are still taken (their window
    /// starts now, they are subscribed at the next connection) and the expired ones make room.
    async fn wait_offline(&mut self, wait: Duration, cancel: &CancellationToken) {
        let retry_at = Instant::now() + wait;
        loop {
            let deadline: Option<Instant> = self.tracker.next_deadline();
            // Offline, the tracker has no request to send: the actions are empty in both branches.
            tokio::select! {
                biased;
                () = cancel.cancelled() => return,
                () = until(Some(retry_at)) => return,
                request = self.requests.recv(), if self.requests_open => {
                    self.on_request(request);
                }
                () = until(deadline) => {
                    self.tracker.on_tick(Instant::now());
                }
                () = until(Some(self.next_summary)) => self.log_summary(),
            }
        }
    }

    /// Carries out `actions` on the socket, bounded in time and cancellable.
    async fn send_actions(
        &mut self,
        ws: &mut Socket,
        actions: Vec<Action>,
        cancel: &CancellationToken,
    ) -> Result<(), SessionEnd> {
        bounded(self.execute(ws, actions), cancel).await
    }

    fn on_request(&mut self, request: Option<FollowRequest>) -> Option<Action> {
        let Some(request) = request else {
            // Still serves the tokens being followed until they expire.
            self.requests_open = false;
            info!("no more follow-up requests will come");
            return None;
        };
        match request {
            FollowRequest::Start(request) => self.follow(&request),
            FollowRequest::Extend {
                mint,
                during,
                answer,
            } => {
                let is_followed: bool = self.tracker.extend(&mint, Instant::now(), during);
                let _ = answer.send(is_followed); // nobody waits any more: a longer follow-up harms nothing
                None
            }
        }
    }

    /// A new token to follow, for a window that depends on the credits left.
    fn follow(&mut self, request: &StartRequest) -> Option<Action> {
        // Time passing raises the allowance: the mode is read again even if nothing was received.
        let change: Option<BudgetMode> = self.meter.evaluate(Utc::now());
        self.log_mode_change(change);
        let window: Duration = match self.meter.mode() {
            BudgetMode::Normal => self.config.window,
            BudgetMode::Degraded => self.config.degraded_window,
        };
        self.tracker
            .start(&request.mint, &request.address, Instant::now(), window)
    }

    /// One read from the socket: the actions a text frame asks for, then the quiet curves to write
    /// again (any frame proves the connection alive), or the end of the session.
    fn on_frame(
        &mut self,
        frame: Option<Result<Message, SocketError>>,
    ) -> Result<Vec<Action>, SessionEnd> {
        if let Some(Ok(message)) = &frame {
            self.count_received(message.len());
        }
        let mut actions: Vec<Action> = match read(frame)? {
            Received::Text(text) => self.on_text(text.as_str()),
            Received::Other => Vec::new(),
        };
        actions.extend(self.tracker.repeat_quiet(Instant::now(), Utc::now()));
        Ok(actions)
    }

    /// Every byte received is billed, whether the frame is useful or not.
    fn count_received(&mut self, len: usize) {
        let bytes = len as u64;
        self.stats.frames += 1;
        self.stats.bytes += bytes;
        let change: Option<BudgetMode> = self.meter.record_bytes(bytes, Utc::now());
        self.log_mode_change(change);
    }

    fn log_mode_change(&self, change: Option<BudgetMode>) {
        let credits_used: u64 = self.meter.used_credits();
        match change {
            None => {}
            Some(BudgetMode::Degraded) => warn!(
                credits_used,
                window_secs = self.config.degraded_window.as_secs(),
                "Helius credits spent too fast: shorter window for new tokens"
            ),
            Some(BudgetMode::Normal) => info!(
                credits_used,
                window_secs = self.config.window.as_secs(),
                "Helius credits back under the budget: full window for new tokens"
            ),
        }
    }

    /// One text frame: parse it, route it to the tracker. Nothing here can stop the session: a
    /// frame that cannot be read is counted and logged, the next one is still read.
    fn on_text(&mut self, text: &str) -> Vec<Action> {
        // Taken here, at reception: Solana's own notification carries only a slot.
        let received_at = Utc::now();
        let now = Instant::now();
        match parse_incoming(text) {
            Ok(Incoming::SubscribeAck { id, subscription }) => self
                .tracker
                .on_subscribe_ack(id, subscription, now)
                .into_iter()
                .collect(),
            Ok(Incoming::UnsubscribeAck { id, unsubscribed }) => {
                if !unsubscribed {
                    debug!(id, "the server did not know this subscription");
                }
                self.tracker.on_unsubscribe_ack(id);
                Vec::new()
            }
            Ok(Incoming::RpcError { id, code, message }) => {
                // The message is already cleaned and bounded by the parser; `?` quotes it anyway.
                warn!(?id, code, message = ?message, "the server refused a request");
                match id {
                    Some(id) => self
                        .tracker
                        .on_request_error(id, code)
                        .into_iter()
                        .collect(),
                    None => Vec::new(),
                }
            }
            Ok(Incoming::Account(update)) => self.tracker.on_account(&update, now, received_at),
            Err(e) => {
                self.stats.unreadable_frames += 1;
                warn!(error = ?e, frame = %snippet(text), "ignoring an unusable frame");
                Vec::new()
            }
        }
    }

    /// Carries out the tracker's actions: requests go on the socket, snapshots to the writer.
    async fn execute(&mut self, ws: &mut Socket, actions: Vec<Action>) -> Result<(), SocketError> {
        for action in actions {
            match action {
                Action::Subscribe {
                    request_id,
                    address,
                } => {
                    ws.send(Message::text(subscribe_request(request_id, &address)))
                        .await?;
                }
                Action::Unsubscribe {
                    request_id,
                    subscription,
                } => {
                    ws.send(Message::text(unsubscribe_request(request_id, subscription)))
                        .await?;
                }
                Action::Write(snapshot) => self.queue_write(snapshot),
            }
        }
        Ok(())
    }

    /// Hands a snapshot to the writer without waiting: a slow database must not freeze the reading.
    fn queue_write(&mut self, snapshot: Snapshot) {
        let Err(e): Result<(), TrySendError<Snapshot>> = self.writer.try_queue(snapshot) else {
            return;
        };
        self.stats.writes_dropped += 1;
        let dropped_so_far: u64 = self.stats.writes_dropped;
        if dropped_so_far % LOG_EVERY_DROPS != 1 {
            return;
        }
        match e {
            TrySendError::Full(_) => {
                warn!(dropped_so_far, "curve snapshots lost: write queue full");
            }
            // The writer task is gone (it panicked): nothing will be stored any more.
            TrySendError::Closed(_) => error!(
                dropped_so_far,
                "curve snapshots lost: the writer task is not running"
            ),
        }
    }

    /// The periodic line: is the feed alive, what does it cost, what does it lose. Counters since
    /// the start of the process.
    fn log_summary(&mut self) {
        self.next_summary = Instant::now() + self.config.summary_every;
        let tracker: TrackerStats = self.tracker.stats();
        let writer: WriterStats = self.writer.stats();
        info!(
            live = self.tracker.live(),
            started = tracker.started,
            over_capacity = tracker.over_capacity,
            connections = self.stats.connections,
            frames = self.stats.frames,
            bytes = self.stats.bytes,
            unreadable_frames = self.stats.unreadable_frames,
            credits_used = self.meter.used_credits(),
            budget = ?self.meter.mode(),
            repeated = tracker.repeated,
            extend_missed = tracker.extend_missed,
            stored = writer.inserted,
            late = writer.late,
            unknown_token = writer.unknown_token,
            not_stored = writer.failed + writer.refused,
            writes_dropped = self.stats.writes_dropped,
            "curve feed summary"
        );
    }

    /// Asked to stop: unsubscribe what is live if the socket still answers, then close. Best
    /// effort and bounded: the server drops the subscriptions with the connection anyway.
    async fn say_goodbye(&mut self, ws: &mut Socket) {
        let unsubscribes: Vec<Action> = self.tracker.shutdown();
        match timeout(GOODBYE_TIMEOUT, self.execute(ws, unsubscribes)).await {
            Ok(Ok(())) => {}
            Ok(Err(e)) => debug!(error = %e, "could not unsubscribe before closing"),
            Err(_) => debug!("unsubscribing took too long, closing anyway"),
        }
        close_politely(ws).await;
    }
}

/// Runs a send, but never for longer than [`SEND_TIMEOUT`] and never past a stop: a peer that
/// stopped reading would otherwise block it for ever, out of reach of the `select!` that watches
/// the cancellation.
async fn bounded(
    send: impl Future<Output = Result<(), SocketError>>,
    cancel: &CancellationToken,
) -> Result<(), SessionEnd> {
    let sent = tokio::select! {
        biased;
        () = cancel.cancelled() => return Err(SessionEnd::Cancelled),
        sent = timeout(SEND_TIMEOUT, send) => sent,
    };
    match sent {
        Ok(Ok(())) => Ok(()),
        Ok(Err(e)) => Err(SessionEnd::Failed(format!("send: {e}"))),
        Err(_) => Err(SessionEnd::Failed("send: timeout".to_owned())),
    }
}

/// Waits for `deadline`, or forever when there is none.
async fn until(deadline: Option<Instant>) {
    match deadline {
        Some(deadline) => sleep_until(tokio::time::Instant::from_std(deadline)).await,
        None => std::future::pending().await,
    }
}

#[cfg(test)]
#[path = "curve_feed_tests.rs"]
mod tests;
