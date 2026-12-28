//! What the hype is computed from, and what it says.

/// The three things that are measured.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HypeMeasure {
    /// Price of SOL: what everybody pays with.
    SolPrice,
    /// Tokens created per hour.
    Creations,
    /// Average volume of an analysed token. An average, not a sum: the number of analysed tokens is
    /// set by the network budget, so a sum would measure the budget.
    TokenVolume,
}

impl HypeMeasure {
    pub const ALL: [HypeMeasure; 3] = [
        HypeMeasure::SolPrice,
        HypeMeasure::Creations,
        HypeMeasure::TokenVolume,
    ];
}

/// One measure: its value now and its past values, all in the same unit and over the same duration.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Series {
    /// `None`: not measured now.
    pub current: Option<u64>,
    /// Without the current value. The order does not matter. An hour or a day nobody observed is left
    /// out, never written 0: a hole would lower the average and make the present look hot.
    pub history: Vec<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct HypeInput {
    pub sol_price: Series,
    pub creations: Series,
    pub token_volume: Series,
}

impl HypeInput {
    pub fn of(&self, measure: HypeMeasure) -> &Series {
        match measure {
            HypeMeasure::SolPrice => &self.sol_price,
            HypeMeasure::Creations => &self.creations,
            HypeMeasure::TokenVolume => &self.token_volume,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HypeOutcome {
    Graded {
        current: u64,
        /// Cut to an integer, to be shown; the ratio is computed on the exact one.
        average: u64,
        /// `current / average`, in bps: 10 000 = as usual.
        ratio_bps: u64,
    },
    /// No value now: earns 0.
    NotMeasured,
    /// Too few past values to know what is usual.
    ShortHistory { points: usize, needed: usize },
    /// The past is all zeros: nothing to compare with.
    EmptyHistory,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HypePart {
    pub measure: HypeMeasure,
    pub outcome: HypeOutcome,
    pub points: u32,
    pub max: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HypeReport {
    /// Out of 100. `None`: one measure has no usable history, or nothing at all is measured now (0
    /// would read as a dead market). Read it with `parts`: a measure missing now lowers it.
    pub total: Option<u32>,
    /// One per measure, in the order of [`HypeMeasure::ALL`].
    pub parts: Vec<HypePart>,
}
