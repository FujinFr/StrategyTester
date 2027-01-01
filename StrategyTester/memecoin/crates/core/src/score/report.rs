//! What the score answers: the number, where it comes from, and everything it could not see.

use crate::filters::{Bps, Criterion, FreshnessError, Reason, Status};

/// The four weighted parts of the score (spec § 8). "Viral" has weight 0 in the spec and no
/// measure yet (spec § 10), so it has no pillar: adding it later is one more variant.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pillar {
    /// Security and absence of manipulation.
    Security,
    /// Exit possible: curve depth and slippage.
    Exit,
    /// Quality of the market activity.
    Activity,
    /// Distribution and apparent independence of the holders.
    Distribution,
}

impl Pillar {
    /// Every pillar, in report order.
    pub const ALL: [Pillar; 4] = [
        Pillar::Security,
        Pillar::Exit,
        Pillar::Activity,
        Pillar::Distribution,
    ];
}

/// One thing the score looks at. Not the same as a filter [`Criterion`]: a criterion is what a
/// filter *judges* (pass / fail), a factor is what the score *rewards* (more or less points), and
/// the score has factors (volume, buy pressure…) that no filter looks at.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Factor {
    // --- Security ---
    /// Share held by the creator and linked wallets (lower is better).
    CreatorShare,
    /// Share bought in the first slots (lower is better).
    EarlyBuys,
    /// Share of their position the creator has sold (lower is better).
    CreatorSells,
    /// Mint / freeze authorities (revoked is the only good answer).
    Authorities,
    /// Share of the volume made by wallets that bought and sold inside the window (lower is better).
    RoundTrips,
    // --- Exit ---
    /// SOL really deposited in the curve (higher is better).
    CurveDepth,
    /// Slippage of the simulated buy, fees included (lower is better).
    Slippage,
    // --- Activity ---
    /// Volume over 5 minutes (higher is better).
    Volume,
    /// Distinct buyers as a share of distinct buyers + sellers (higher is better).
    BuyPressure,
    /// Average trade size: volume / trades (higher is better: dust trades are cheap to fake).
    AverageTrade,
    // --- Distribution ---
    /// Share of the top 10 holders (lower is better).
    TopHolders,
    /// Distinct buyers over 5 minutes (higher is better).
    DistinctBuyers,
    /// Trades per distinct buyer (lower is better: few wallets trading a lot is not independence).
    TradesPerBuyer,
}

impl Factor {
    /// Every factor, in report order (grouped by pillar).
    pub const ALL: [Factor; 13] = [
        Factor::CreatorShare,
        Factor::EarlyBuys,
        Factor::CreatorSells,
        Factor::Authorities,
        Factor::RoundTrips,
        Factor::CurveDepth,
        Factor::Slippage,
        Factor::Volume,
        Factor::BuyPressure,
        Factor::AverageTrade,
        Factor::TopHolders,
        Factor::DistinctBuyers,
        Factor::TradesPerBuyer,
    ];

    /// The pillar this factor feeds.
    pub fn pillar(self) -> Pillar {
        match self {
            Factor::CreatorShare
            | Factor::EarlyBuys
            | Factor::CreatorSells
            | Factor::Authorities
            | Factor::RoundTrips => Pillar::Security,
            Factor::CurveDepth | Factor::Slippage => Pillar::Exit,
            Factor::Volume | Factor::BuyPressure | Factor::AverageTrade => Pillar::Activity,
            Factor::TopHolders | Factor::DistinctBuyers | Factor::TradesPerBuyer => {
                Pillar::Distribution
            }
        }
    }
}

/// Why a factor could not be graded. Never counted as good: it earns 0 points.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Absence {
    /// The worker did not measure it.
    NotObserved,
    /// The measurement is older than the allowed age.
    Stale { age_secs: u64 },
    /// The measurement claims to be from after `now`.
    ObservedInTheFuture,
    /// The measurement exists but cannot be graded: a share above 100 %, no buyer to divide by,
    /// a curve that cannot be priced.
    Unusable,
}

impl From<FreshnessError> for Absence {
    /// A measurement too old or dated in the future is missing for the score.
    fn from(error: FreshnessError) -> Self {
        match error {
            FreshnessError::InTheFuture => Absence::ObservedInTheFuture,
            FreshnessError::Stale { age_secs } => Absence::Stale { age_secs },
        }
    }
}

/// The grade of one factor.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    /// Graded: the raw measured value (in the unit of its scale) and the grade it earned.
    Graded { value: u64, grade_bps: Bps },
    /// Not graded, with the reason. Counts as 0 and lowers the confidence.
    Missing(Absence),
}

/// A factor and what it earned.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FactorScore {
    pub factor: Factor,
    pub outcome: Outcome,
}

impl FactorScore {
    /// The grade in bps; a missing factor earns 0, never a default "average".
    pub fn grade_bps(&self) -> Bps {
        match self.outcome {
            Outcome::Graded { grade_bps, .. } => grade_bps,
            Outcome::Missing(_) => 0,
        }
    }
}

/// Points earned by a pillar out of the points it can give (its weight).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SubScore {
    pub points: u32,
    pub max: u32,
}

/// The four sub-scores. `total()` is what the pillars add up to before any cap.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SubScores {
    pub security: SubScore,
    pub exit: SubScore,
    pub activity: SubScore,
    pub distribution: SubScore,
}

impl SubScores {
    /// The sub-score of one pillar.
    pub fn of(&self, pillar: Pillar) -> SubScore {
        match pillar {
            Pillar::Security => self.security,
            Pillar::Exit => self.exit,
            Pillar::Activity => self.activity,
            Pillar::Distribution => self.distribution,
        }
    }

    /// Sum of the points (uncapped).
    pub fn total(&self) -> u32 {
        Pillar::ALL.iter().map(|&p| self.of(p).points).sum()
    }
}

/// A factor that earned a good grade: shown as a positive reason.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Positive {
    pub factor: Factor,
    pub value: u64,
    pub grade_bps: Bps,
}

/// Data the score wanted and did not get.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MissingData {
    pub factor: Factor,
    pub absence: Absence,
}

/// How much a risk weighs on the score.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RiskLevel {
    /// Informational: shown, no effect on the total.
    Warning,
    /// Caps the total (`critical_cap_points`): no other sub-score can compensate it.
    Critical,
}

/// A risk the report names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Risk {
    /// A mint or freeze authority is still active. → `Critical`
    ActiveAuthority { mint: bool, freeze: bool },
    /// Round trips make up at least `critical_from_bps` of the volume: the volume is probably
    /// artificial. → `Critical`
    ArtificialVolume {
        round_trip_share_bps: Bps,
        critical_from_bps: Bps,
    },
    /// The filters let the value through but it sits close to its limit. → `Warning`
    NearFilterLimit {
        criterion: Criterion,
        value: u64,
        limit: u64,
    },
}

impl Risk {
    /// The weight of this risk.
    pub fn level(&self) -> RiskLevel {
        match self {
            Risk::ActiveAuthority { .. } | Risk::ArtificialVolume { .. } => RiskLevel::Critical,
            Risk::NearFilterLimit { .. } => RiskLevel::Warning,
        }
    }
}

/// How much the score can be trusted, from the share of data it really had.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum ConfidenceLevel {
    /// Most of the data is missing: read the score as a rough guess.
    Low,
    /// Some data is missing.
    Medium,
    /// Nearly every factor was measured.
    High,
}

impl ConfidenceLevel {
    /// As stored and as read.
    pub fn name(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
        }
    }
}

/// The level and the figure it comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Confidence {
    pub level: ConfidenceLevel,
    /// Weighted share of the factors that were graded (a pillar counts for its weight).
    pub coverage_bps: Bps,
}

/// A scored token.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Score {
    /// The score, 0..=100, **after** the cap of a critical risk.
    ///
    /// Never read it alone: missing data earns 0, so a low total may only mean "not measured".
    /// Read it with [`confidence`](Self::confidence) and [`missing`](Self::missing) — a 70 on
    /// `Low` confidence is a guess, a 40 with half the factors missing says little about the token.
    pub total: u32,
    /// The pillars' sum before the cap.
    pub uncapped_total: u32,
    /// `Some(cap)` when a critical risk is present: `total <= cap` whatever the pillars say.
    pub capped_at: Option<u32>,
    pub sub_scores: SubScores,
    /// Every factor and its grade, in a fixed order.
    pub factors: Vec<FactorScore>,
    /// Factors that earned at least `positive_min_bps`.
    pub positives: Vec<Positive>,
    /// Critical risks, then near-limit warnings.
    pub risks: Vec<Risk>,
    /// Every factor that could not be graded: never counted as good.
    pub missing: Vec<MissingData>,
    pub confidence: Confidence,
    /// The filter status the score was computed under (`EligiblePaper` or `Watched`).
    pub status: Status,
    /// The instant (Unix seconds) the score was computed for.
    pub now: u64,
}

/// A token the filters did not let through: no score, and the reasons why.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotScored {
    /// The filter status that blocked the scoring.
    pub status: Status,
    /// The filter reasons that carry that status.
    pub reasons: Vec<Reason>,
    pub now: u64,
}

/// The answer of [`score`](super::score).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ScoreReport {
    Scored(Score),
    NotScored(NotScored),
}
