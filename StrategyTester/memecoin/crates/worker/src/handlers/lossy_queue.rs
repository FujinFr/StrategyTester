//! A queue whose sender never waits: when nobody empties it fast enough, what comes next is lost, and counted.

use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use tokio::sync::mpsc;
use tracing::warn;

#[derive(Debug)]
pub struct LossySender<T> {
    queue: mpsc::Sender<T>,
    dropped: Arc<AtomicU64>,
    /// What travels, for the log: "alert".
    what: &'static str,
}

pub fn lossy_queue<T>(what: &'static str, capacity: usize) -> (LossySender<T>, mpsc::Receiver<T>) {
    let (queue, receiver) = mpsc::channel(capacity);
    let sender = LossySender {
        queue,
        dropped: Arc::default(),
        what,
    };
    (sender, receiver)
}

impl<T> LossySender<T> {
    /// Never waits. `false`: the queue is full or closed, the item is lost.
    pub(super) fn send(&self, item: T) -> bool {
        let Err(e) = self.queue.try_send(item) else {
            return true;
        };
        let so_far: u64 = self.dropped.fetch_add(1, Ordering::Relaxed) + 1;
        warn!(error = %e, so_far, what = self.what, "lost: its queue is full or closed");
        false
    }

    pub fn dropped(&self) -> u64 {
        self.dropped.load(Ordering::Relaxed)
    }
}

// not derived: that would ask `T` to be `Clone` too
impl<T> Clone for LossySender<T> {
    fn clone(&self) -> Self {
        Self {
            queue: self.queue.clone(),
            dropped: Arc::clone(&self.dropped),
            what: self.what,
        }
    }
}
