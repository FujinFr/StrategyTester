//! The filtered strategy of the simulator: one simulated buy per token the filters approve. Its results are
//! compared with the baseline's, which buys everything (`signal_sink`).
//!
//! ```text
//!  verdict ── eligible, not a mayhem token, first time ──► SignalSender ──► paper loop
//!                                                     └──► TrackerHandle::extend ──► curve feed
//! ```

use std::time::Duration;

use memecoin_core::{Status, ValidPaperConfig};
use tracing::warn;

use super::curve_feed::TrackerHandle;
use super::signal_sink::SignalSender;
use crate::models::PaperStrategy;
use crate::repositories::PaperSignal;
use crate::services::{Assessment, NewToken};

/// Stored with the position (`decisionReasons`).
pub const FILTERED_REASON: &str = "filtered: the filters approved the token";

/// Turns verdicts into simulated buys.
#[derive(Debug, Clone)]
pub struct FilteredBuys {
    signals: SignalSender,
    tracker: TrackerHandle,
    follow_for: Duration,
}

impl FilteredBuys {
    /// `config`: the one of the simulator, which says how long a position needs its curve.
    pub fn new(signals: SignalSender, tracker: TrackerHandle, config: &ValidPaperConfig) -> Self {
        // The buy and the sale each come one latency after their decision.
        let longest: u64 = config.max_duration_secs + 2 * config.latency_secs;
        Self {
            signals,
            tracker,
            follow_for: Duration::from_secs(longest),
        }
    }

    /// Buys if the verdict allows it, and says whether it did: the caller asks no more for a token
    /// already bought. A token not known to be outside of the mayhem mode is not bought: an unknown
    /// never approves. Nor is a token whose curve is no longer followed: its sale would have no price.
    /// A buy that fails is not done: the next verdict may do it.
    pub(super) async fn buy(&self, token: &NewToken, verdict: &Assessment) -> bool {
        if verdict.filters.status != Status::EligiblePaper || token.is_mayhem != Some(false) {
            return false;
        }
        // Counted from the verdict: the curve must still be priced when the position ends.
        if !self.tracker.extend(&token.mint, self.follow_for).await {
            warn!(mint = %token.mint, "approved token not bought: its curve is not followed any more");
            return false;
        }
        self.signals.send(PaperSignal {
            mint: token.mint.clone(),
            strategy: PaperStrategy::Filtered,
            at: verdict.at,
            reasons: vec![FILTERED_REASON.to_owned()],
        })
    }
}
