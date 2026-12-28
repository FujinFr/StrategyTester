//! Weight, scale and shortest history of each measure. Every number is a **hypothesis**: none has
//! been validated on real data. Constants for now: they become settings when there is data to tune
//! them on.

use super::report::HypeMeasure;
use crate::score::Ramp;

/// Sum of the weights: the total is out of 100.
pub const HYPE_WEIGHTS_TOTAL: u32 = 100;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HypeScale {
    /// Points the measure can give.
    pub weight: u32,
    /// "Now over average", in bps (10 000 = as usual): where the points start and where they are full.
    pub ratio_bps: Ramp,
    /// Points of history needed before the measure can be compared with anything.
    pub min_history: usize,
}

impl HypeMeasure {
    pub const fn scale(self) -> HypeScale {
        match self {
            // The price of a coin moves far less than an activity: ±15 % is already a lot.
            HypeMeasure::SolPrice => HypeScale {
                weight: 40,
                ratio_bps: Ramp::new(8_500, 11_500),
                min_history: 20, // days, out of the 30 asked for
            },
            HypeMeasure::Creations | HypeMeasure::TokenVolume => HypeScale {
                weight: 30,
                ratio_bps: Ramp::new(5_000, 15_000),
                min_history: 24, // hours: a full day, so the night does not pass for the usual level
            },
        }
    }
}
