//! The curve feed (ADR-018, wave W5): one Helius websocket session that carries out the
//! [`Tracker`]'s actions — subscribe to each new token's bonding curve, route the notifications
//! back to the tracker, hand its snapshots to a separate writer, unsubscribe, stop cleanly.
//!
//! ```text
//!  ingestion ──TrackerHandle::start (try_send, never waits)──► requests (mpsc 256)
//!                                                                  │
//!   cancel ──►┐                       ┌────────────────────────────┘
//!   request ─►│  select! (biased)     ▼                    Action::Write
//!   deadline ►├──► Tracker ──────────────────────────────────────────► writes (mpsc 1024)
//!   frame ───►┘    (services)  Subscribe / Unsubscribe                      │ try_send: full = lost
//!        ▲              │                                                   ▼
//!        │              ▼                                      writer task: 3 tries, 5 s each
//!   Helius ws ◄── accountSubscribe / accountUnsubscribe        SnapshotSink ──► `curvesnapshots`
//! ```
//!
//! The feed only LISTENS: `accountSubscribe` and `accountUnsubscribe` are the only requests it can
//! build. A slow database never stalls the socket: the writer is its own task, and a full queue
//! loses the newest snapshot (counted, logged) rather than wait.
//!
//! One session only for now. Reconnection with backoff, the 45 s ping, the credit meter and the
//! 60 s summary are wave W6: they wrap [`run_session`] in [`run_curve_feed`], which already keeps
//! the tracker across sessions (`on_disconnected` / `on_connected`).

use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use backon::ExponentialBackoff;
use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use tokio::time::{sleep, sleep_until, timeout};
use tokio_tungstenite::tungstenite::{Error as SocketError, Message};
use tokio_util::sync::CancellationToken;
use tracing::{debug, error, info, warn};

use super::socket::{SessionEnd, Socket, close_politely, connect};
use crate::config::{Secret, SnapshotSettings, ws_host_for_logs};
use crate::integrations::solana_pubsub::{
    Incoming, MAX_FRAME_BYTES, parse_incoming, subscribe_request, unsubscribe_request,
};
use crate::repositories::{SnapshotSink, WriteOutcome};
use crate::services::{Action, Snapshot, Tracker, TrackerStats};
use crate::utils::retry::write_retry_waits;
use crate::utils::text::snippet;

/// Requests waiting for the feed (ingestion → feed). Small: the ingestion rate is a few tokens a
/// second, and a full queue means the feed is down, where waiting would help nobody.
pub const START_QUEUE: usize = 256;
/// Snapshots waiting for the writer (feed → database).
pub const WRITE_QUEUE: usize = 1024;
/// How many times a snapshot write is tried in all, and how long one try may last.
pub const WRITE_ATTEMPTS: usize = 3;
pub const WRITE_TIMEOUT: Duration = Duration::from_secs(5);
/// How long the writer may take, after the stop, to empty its queue.
pub const DRAIN_TIMEOUT: Duration = Duration::from_secs(5);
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
    /// Most curves followed at once.
    pub max_live: usize,
    pub write_queue: usize,
    pub write_timeout: Duration,
    pub drain_timeout: Duration,
}

impl FeedConfig {
    /// The production values around the operator's settings.
    pub fn from_settings(settings: &SnapshotSettings) -> Self {
        Self {
            url: settings.helius_ws_url.clone(),
            window: settings.window,
            max_live: settings.max_live,
            write_queue: WRITE_QUEUE,
            write_timeout: WRITE_TIMEOUT,
            drain_timeout: DRAIN_TIMEOUT,
        }
    }
}

/// One new token to follow: its mint (the key of everything) and its bonding-curve address (what
/// the subscription is made on).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StartRequest {
    pub mint: String,
    pub address: String,
}

/// What the ingestion holds to ask the feed to follow a token. Cloneable; it never waits.
#[derive(Debug, Clone)]
pub struct TrackerHandle {
    sender: mpsc::Sender<StartRequest>,
    dropped: Arc<AtomicU64>,
}

/// The two ends of the request queue: the handle for the ingestion, the receiver for the feed.
pub fn start_channel(capacity: usize) -> (TrackerHandle, mpsc::Receiver<StartRequest>) {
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
        let (reason, request) = match self.sender.try_send(request) {
            Ok(()) => return true,
            Err(mpsc::error::TrySendError::Full(request)) => ("queue full", request),
            Err(mpsc::error::TrySendError::Closed(request)) => ("feed stopped", request),
        };
        let dropped_so_far: u64 = self.dropped.fetch_add(1, Ordering::Relaxed) + 1;
        warn!(mint = %request.mint, reason, dropped_so_far, "curve follow-up request dropped");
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
    /// Frames that were not understood (the session goes on).
    pub unreadable_frames: u64,
    /// Snapshots lost because the writer's queue was full or the writer was gone.
    pub writes_dropped: u64,
}

/// What the writer task did with the snapshots it received.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct WriterStats {
    pub inserted: u64,
    pub duplicate: u64,
    pub unknown_token: u64,
    /// Still failing after every try.
    pub failed: u64,
}

/// How the feed ended, and what it counted.
#[derive(Debug)]
pub struct FeedReport {
    pub end: SessionEnd,
    pub feed: FeedStats,
    pub tracker: TrackerStats,
    pub writer: WriterStats,
}

/// Runs until `cancel` is triggered or the session ends, then empties the writer's queue (within
/// `drain_timeout`). `requests` is the receiving end of [`start_channel`].
///
/// `sink` is shared (`Arc`): the writer is a separate task and must own its handle on it.
pub async fn run_curve_feed<S>(
    config: &FeedConfig,
    sink: Arc<S>,
    mut requests: mpsc::Receiver<StartRequest>,
    cancel: &CancellationToken,
) -> FeedReport
where
    S: SnapshotSink + Send + Sync + 'static,
{
    let (writes, queue) = mpsc::channel::<Snapshot>(config.write_queue.max(1));
    let stop_writer = CancellationToken::new();
    let writer: JoinHandle<WriterStats> = tokio::spawn(run_writer(
        sink,
        queue,
        config.write_timeout,
        stop_writer.clone(),
    ));

    // Outlives the sessions (W6): reconnecting does not forget the tokens being followed.
    let mut tracker: Tracker = Tracker::new(config.max_live);
    let mut stats = FeedStats::default();
    let end = Session {
        config,
        tracker: &mut tracker,
        requests: &mut requests,
        writes: &writes,
        stats: &mut stats,
    }
    .run(cancel)
    .await;
    info!(reason = end.reason(), "curve feed stopped");

    // The queue closes when the last sender is gone: the writer then finishes what is left.
    drop(writes);
    let writer: WriterStats = drain(writer, &stop_writer, config.drain_timeout).await;
    FeedReport {
        end,
        feed: stats,
        tracker: tracker.stats(),
        writer,
    }
}

/// One websocket connection, with the state it works on.
struct Session<'a> {
    config: &'a FeedConfig,
    tracker: &'a mut Tracker,
    requests: &'a mut mpsc::Receiver<StartRequest>,
    writes: &'a mpsc::Sender<Snapshot>,
    stats: &'a mut FeedStats,
}

/// What a turn of the loop woke up for.
enum Event {
    Cancelled,
    /// `None`: every handle is gone, no token will ever be requested again.
    Request(Option<StartRequest>),
    Deadline,
    Frame(Option<Result<Message, SocketError>>),
}

impl Session<'_> {
    /// Connect, serve, and say goodbye (cancelled) or mark every token offline (any other end).
    async fn run(&mut self, cancel: &CancellationToken) -> SessionEnd {
        let mut ws: Socket = match connect(&self.config.url, MAX_MESSAGE_BYTES, cancel).await {
            Ok(ws) => ws,
            Err(end) => return end,
        };
        info!(ws_host = %ws_host_for_logs(&self.config.url), "connected to the curve feed");
        let end = self.serve(&mut ws, cancel).await;
        match end {
            SessionEnd::Cancelled => self.say_goodbye(&mut ws).await,
            SessionEnd::Closed | SessionEnd::Failed(_) => self.tracker.on_disconnected(),
        }
        end
    }

    /// The read loop. `biased;`: the branches are polled in this order, so a stop wins over a flood
    /// of frames, a new token over a deadline, a deadline over the next frame.
    async fn serve(&mut self, ws: &mut Socket, cancel: &CancellationToken) -> SessionEnd {
        // First connection: nothing to resume. After a reconnection (W6): the live tokens again.
        let resumed: Vec<Action> = self.tracker.on_connected(Instant::now());
        if let Err(end) = self.send_actions(ws, resumed, cancel).await {
            return end;
        }
        let mut requests_open = true;
        loop {
            let deadline: Option<Instant> = self.tracker.next_deadline();
            let event = tokio::select! {
                biased;
                () = cancel.cancelled() => Event::Cancelled,
                request = self.requests.recv(), if requests_open => Event::Request(request),
                () = until(deadline) => Event::Deadline,
                frame = ws.next() => Event::Frame(frame),
            };
            let step: Result<Vec<Action>, SessionEnd> = match event {
                Event::Cancelled => return SessionEnd::Cancelled,
                Event::Request(Some(request)) => Ok(self.start(&request)),
                Event::Request(None) => {
                    // Still serves the tokens being followed until they expire.
                    requests_open = false;
                    info!("no more follow-up requests will come");
                    Ok(Vec::new())
                }
                Event::Deadline => Ok(self.tracker.on_tick(Instant::now())),
                Event::Frame(frame) => self.on_frame(frame),
            };
            let sent: Result<(), SessionEnd> = match step {
                Ok(actions) => self.send_actions(ws, actions, cancel).await,
                Err(end) => Err(end),
            };
            if let Err(end) = sent {
                return end;
            }
        }
    }

    /// Carries out `actions`, but never for longer than [`SEND_TIMEOUT`] and never past a stop: a
    /// peer that stopped reading would otherwise block the send for ever, out of reach of the
    /// `select!` that watches the cancellation.
    async fn send_actions(
        &mut self,
        ws: &mut Socket,
        actions: Vec<Action>,
        cancel: &CancellationToken,
    ) -> Result<(), SessionEnd> {
        let sent = tokio::select! {
            biased;
            () = cancel.cancelled() => return Err(SessionEnd::Cancelled),
            sent = timeout(SEND_TIMEOUT, self.execute(ws, actions)) => sent,
        };
        match sent {
            Ok(Ok(())) => Ok(()),
            Ok(Err(e)) => Err(SessionEnd::Failed(format!("send: {e}"))),
            Err(_) => Err(SessionEnd::Failed("send: timeout".to_owned())),
        }
    }

    /// A new token to follow.
    fn start(&mut self, request: &StartRequest) -> Vec<Action> {
        self.tracker
            .start(
                &request.mint,
                &request.address,
                Instant::now(),
                self.config.window,
            )
            .into_iter()
            .collect()
    }

    /// One read from the socket: the actions a text frame asks for, or the end of the session.
    fn on_frame(
        &mut self,
        frame: Option<Result<Message, SocketError>>,
    ) -> Result<Vec<Action>, SessionEnd> {
        match frame {
            None | Some(Ok(Message::Close(_))) => Err(SessionEnd::Closed),
            Some(Err(e)) => Err(SessionEnd::Failed(format!("read: {e}"))),
            Some(Ok(Message::Text(text))) => Ok(self.on_text(text.as_str())),
            Some(Ok(Message::Binary(bytes))) => {
                warn!(len = bytes.len(), "ignoring an unexpected binary message");
                Ok(Vec::new())
            }
            // Ping/Pong are answered by the library.
            Some(Ok(_)) => Ok(Vec::new()),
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
        if let Err(e) = self.writes.try_send(snapshot) {
            self.stats.writes_dropped += 1;
            let dropped_so_far: u64 = self.stats.writes_dropped;
            match e {
                mpsc::error::TrySendError::Full(snapshot) => warn!(
                    mint = %snapshot.mint,
                    slot = snapshot.slot,
                    dropped_so_far,
                    "curve snapshot lost: write queue full"
                ),
                // The writer task is gone (it panicked): nothing will be stored any more.
                mpsc::error::TrySendError::Closed(snapshot) => error!(
                    mint = %snapshot.mint,
                    slot = snapshot.slot,
                    dropped_so_far,
                    "curve snapshot lost: the writer task is not running"
                ),
            }
        }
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

/// Waits for `deadline`, or forever when there is none.
async fn until(deadline: Option<Instant>) {
    match deadline {
        Some(deadline) => sleep_until(tokio::time::Instant::from_std(deadline)).await,
        None => std::future::pending().await,
    }
}

/// The writer task: stores each snapshot, one at a time, until every sender is gone or `stop` is
/// triggered (the drain ran out of time). In both cases it returns what it counted.
async fn run_writer<S: SnapshotSink>(
    sink: Arc<S>,
    mut queue: mpsc::Receiver<Snapshot>,
    write_timeout: Duration,
    stop: CancellationToken,
) -> WriterStats {
    let mut stats = WriterStats::default();
    loop {
        let snapshot: Snapshot = tokio::select! {
            biased;
            () = stop.cancelled() => break,
            next = queue.recv() => match next {
                Some(snapshot) => snapshot,
                None => break,
            },
        };
        // A write that hangs is cut at once by the stop: its snapshot is the one that is lost.
        let written = tokio::select! {
            biased;
            () = stop.cancelled() => break,
            written = write_with_retry(sink.as_ref(), &snapshot, write_timeout) => written,
        };
        match written {
            Ok(WriteOutcome::Inserted) => {
                stats.inserted += 1;
                debug!(mint = %snapshot.mint, slot = snapshot.slot, "curve snapshot stored");
            }
            Ok(WriteOutcome::Duplicate) => {
                stats.duplicate += 1;
                debug!(mint = %snapshot.mint, "curve snapshot already stored");
            }
            Ok(WriteOutcome::UnknownToken) => {
                stats.unknown_token += 1;
                warn!(mint = %snapshot.mint, "no token document for this mint: snapshot dropped");
            }
            Err(why) => {
                stats.failed += 1;
                error!(mint = %snapshot.mint, error = %why, "curve snapshot not stored");
            }
        }
    }
    stats
}

/// One snapshot, tried [`WRITE_ATTEMPTS`] times (each at most `write_timeout`, short waits between
/// two). Safe to repeat: the sink is idempotent per `{ mint, captured_at }`, so a write that went
/// through but whose answer was lost comes back as `Duplicate`. An unknown token is an answer, not
/// a failure: it is not retried. After the last failure the snapshot is dropped, by decision.
async fn write_with_retry<S: SnapshotSink>(
    sink: &S,
    snapshot: &Snapshot,
    write_timeout: Duration,
) -> Result<WriteOutcome, String> {
    let mut waits: ExponentialBackoff = write_retry_waits(WRITE_ATTEMPTS);
    loop {
        let attempt = timeout(
            write_timeout,
            sink.write(&snapshot.mint, snapshot.captured_at, &snapshot.state),
        )
        .await;
        let failure: String = match attempt {
            Ok(Ok(outcome)) => return Ok(outcome),
            Ok(Err(e)) => e.to_string(),
            Err(_) => "timeout".to_owned(),
        };
        match waits.next() {
            Some(wait) => {
                warn!(mint = %snapshot.mint, error = %failure, "snapshot write failed, retrying");
                sleep(wait).await;
            }
            None => return Err(failure),
        }
    }
}

/// Waits for the writer to empty its queue, but not for ever: a database that hangs must not
/// hold the process once it was asked to stop. When the time is up the writer is told to stop and
/// still hands back what it counted (the snapshots left in its queue are lost).
async fn drain(
    mut writer: JoinHandle<WriterStats>,
    stop: &CancellationToken,
    drain_timeout: Duration,
) -> WriterStats {
    let joined = match timeout(drain_timeout, &mut writer).await {
        Ok(joined) => joined,
        Err(_) => {
            warn!(
                "the snapshot writer did not finish in time: the snapshots still queued are lost"
            );
            stop.cancel();
            writer.await
        }
    };
    joined.unwrap_or_else(|e| {
        error!(error = %e, "the snapshot writer task failed");
        WriterStats::default()
    })
}

#[cfg(test)]
#[path = "curve_feed_tests.rs"]
mod tests;
