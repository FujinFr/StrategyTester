//! Whether trades are missing from the list, read from the reserves they leave behind.

use super::trade::{Launch, Trade};

/// From when on the list holds every trade.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Coverage {
    SinceLaunch,
    /// Trades are missing somewhere before this trade, dated in Unix seconds.
    Since(u64),
}

impl Coverage {
    /// Each trade must start from the token reserves the previous one left. The SOL reserves are not
    /// compared: on tokens in "mayhem" mode they move between two trades (live capture, 2026-12-23).
    ///
    /// Trades that cancel out exactly (a buy and a sale of the same amount) are missed unseen.
    pub(super) fn of(launch: &Launch, trades: &[Trade]) -> Self {
        let mut expected: u64 = launch.initial_token_reserves;
        let mut coverage = Self::SinceLaunch;
        for trade in trades {
            if trade.token_reserves_before() != Some(expected) {
                coverage = Self::Since(trade.at);
            }
            expected = trade.token_reserves_after;
        }
        coverage
    }

    pub(super) fn is_complete(self) -> bool {
        self == Self::SinceLaunch
    }

    /// Nothing is missing from `start` (Unix seconds) on. A trade dated `start` itself may have
    /// missing neighbours in the same second, hence the strict comparison.
    pub(super) fn reaches(self, start: u64) -> bool {
        match self {
            Self::SinceLaunch => true,
            Self::Since(first) => first < start,
        }
    }
}
