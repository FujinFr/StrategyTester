//! Mirror of `memecoin/api/src/modules/tokens/entities/curve-snapshot.entity.ts` (collection
//! `curvesnapshots`). A field change there means a change here, and the other way round.

use chrono::{DateTime, Utc};
use memecoin_core::{CurvePoint, CurveState};
use mongodb::bson::{self, Decimal128, oid::ObjectId};
use serde::{Deserialize, Serialize};

use crate::utils::mongo::date;

/// One document of `curvesnapshots`. `_id` is not here: MongoDB generates it.
///
/// The four reserves are on-chain `u64`: stored as `Decimal128` with exponent 0, so even values
/// above 2^63 (where `Int64` overflows) and above 2^53 (where a JS number rounds) stay exact.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CurveSnapshotDoc {
    pub token: ObjectId,
    /// BSON date, in **milliseconds** since the Unix epoch (explicit conversion in [`Self::new`]).
    pub captured_at: bson::DateTime,
    pub virtual_sol_reserves: Decimal128,
    pub virtual_token_reserves: Decimal128,
    pub real_sol_reserves: Decimal128,
    pub real_token_reserves: Decimal128,
    pub is_curve_complete: bool,
    /// The curve did not move: its last state, written again so that it stays recent (ADR-023).
    /// Absent = a real change.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub is_repeat: bool,
    /// When MongoDB erases it (TTL index of the API); absent = kept for good.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<bson::DateTime>,
}

impl CurveSnapshotDoc {
    /// `captured_at` is the reception instant of the frame that gave or confirmed the state: Solana gives a slot,
    /// not a time.
    pub fn new(
        token: ObjectId,
        captured_at: DateTime<Utc>,
        state: &CurveState,
        is_repeat: bool,
    ) -> Self {
        Self {
            token,
            captured_at: date(captured_at),
            virtual_sol_reserves: u64_to_decimal128(state.virtual_sol_reserves),
            virtual_token_reserves: u64_to_decimal128(state.virtual_token_reserves),
            real_sol_reserves: u64_to_decimal128(state.real_sol_reserves),
            real_token_reserves: u64_to_decimal128(state.real_token_reserves),
            is_curve_complete: state.complete,
            is_repeat,
            expires_at: None,
        }
    }

    #[must_use]
    pub fn expiring_at(self, at: DateTime<Utc>) -> Self {
        Self {
            expires_at: Some(date(at)),
            ..self
        }
    }

    /// What the paper simulation reads. `at` is rounded **up** to the second: rounded down, an
    /// execution could use a state up to one second before it was observed. `None` when a reserve
    /// is not a `u64` or the date is before 1970 (not written by this worker).
    pub fn curve_point(&self) -> Option<CurvePoint> {
        Some(CurvePoint {
            at: u64::try_from(self.captured_at.timestamp_millis())
                .ok()?
                .div_ceil(1_000),
            state: CurveState {
                virtual_sol_reserves: decimal128_to_u64(self.virtual_sol_reserves)?,
                virtual_token_reserves: decimal128_to_u64(self.virtual_token_reserves)?,
                real_sol_reserves: decimal128_to_u64(self.real_sol_reserves)?,
                real_token_reserves: decimal128_to_u64(self.real_token_reserves)?,
                complete: self.is_curve_complete,
            },
        })
    }
}

/// Exact `u64` → `Decimal128`, exponent 0, through the library's own decimal parser.
pub(crate) fn u64_to_decimal128(value: u64) -> Decimal128 {
    value
        .to_string()
        .parse()
        // A u64 has at most 20 digits; Decimal128 holds 34 at exponent 0, so this cannot fail.
        .expect("every u64 fits a Decimal128 exactly")
}

/// The exact `u64` written by [`u64_to_decimal128`]; `None` for anything else.
pub(crate) fn decimal128_to_u64(value: Decimal128) -> Option<u64> {
    value.to_string().parse().ok()
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;

    use super::*;

    fn state() -> CurveState {
        CurveState {
            virtual_sol_reserves: u64::MAX,
            virtual_token_reserves: (1 << 53) + 1,
            real_sol_reserves: 0,
            real_token_reserves: 789_579_081_253_152,
            complete: true,
        }
    }

    #[test]
    fn the_document_has_the_entity_field_names_and_values() {
        let token = ObjectId::from_bytes([7; 12]);
        let at: DateTime<Utc> = Utc.timestamp_millis_opt(1_800_000_000_123).unwrap();
        let doc = bson::to_document(&CurveSnapshotDoc::new(token, at, &state(), false)).unwrap();

        let mut keys: Vec<&str> = doc.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(
            keys,
            [
                "capturedAt",
                "isCurveComplete",
                "realSolReserves",
                "realTokenReserves",
                "token",
                "virtualSolReserves",
                "virtualTokenReserves"
            ]
        );
        assert_eq!(doc.get_object_id("token").unwrap(), token);
        assert_eq!(
            doc.get_datetime("capturedAt").unwrap().timestamp_millis(),
            1_800_000_000_123
        );
        assert!(doc.get_bool("isCurveComplete").unwrap());

        let erased = CurveSnapshotDoc::new(token, at, &state(), false).expiring_at(at);
        let doc = bson::to_document(&erased).unwrap();
        assert_eq!(doc.get_datetime("expiresAt").unwrap(), &date(at));

        let repeat = CurveSnapshotDoc::new(token, at, &state(), true);
        let doc = bson::to_document(&repeat).unwrap();
        assert!(doc.get_bool("isRepeat").unwrap());
    }

    #[test]
    fn every_reserve_is_stored_as_the_exact_integer() {
        let doc = CurveSnapshotDoc::new(ObjectId::new(), Utc::now(), &state(), false);
        assert_eq!(doc.virtual_sol_reserves.to_string(), "18446744073709551615");
        assert_eq!(doc.virtual_token_reserves.to_string(), "9007199254740993");
        assert_eq!(doc.real_sol_reserves.to_string(), "0");
        assert_eq!(doc.real_token_reserves.to_string(), "789579081253152");
    }

    #[test]
    fn the_decimal_has_exponent_zero() {
        // BID layout: the biased exponent (6176 for 0) sits in bits 113..127 of the little-endian
        // 128-bit value, so `0` is 0x3040_0000_0000_0000 in its high half.
        let high = u64::from_le_bytes(u64_to_decimal128(0).bytes()[8..].try_into().unwrap());
        assert_eq!(high, 0x3040_0000_0000_0000);
    }

    #[test]
    fn a_stored_snapshot_gives_back_its_state_at_the_next_whole_second() {
        for (millis, second) in [
            (1_800_000_000_000, 1_800_000_000),
            (1_800_000_000_001, 1_800_000_001),
            (1_800_000_000_999, 1_800_000_001),
        ] {
            let at: DateTime<Utc> = Utc.timestamp_millis_opt(millis).unwrap();
            let doc = CurveSnapshotDoc::new(ObjectId::new(), at, &state(), false);
            let point: CurvePoint = doc.curve_point().unwrap();
            assert_eq!((point.at, point.state), (second, state()));
        }
    }

    #[test]
    fn a_reserve_that_is_not_a_u64_gives_no_point() {
        for bad in ["-1", "1.5", "1E+3", "18446744073709551616", "NaN"] {
            let mut doc = CurveSnapshotDoc::new(ObjectId::new(), Utc::now(), &state(), false);
            doc.real_sol_reserves = bad.parse().unwrap();
            assert_eq!(doc.curve_point(), None, "{bad}");
        }
    }

    proptest::proptest! {
        #[test]
        fn prop_every_u64_round_trips(value in proptest::prelude::any::<u64>()) {
            proptest::prop_assert_eq!(u64_to_decimal128(value).to_string(), value.to_string());
        }
    }
}
