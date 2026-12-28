//! Turns what was stored into the hourly series the hype compares.
//!
//! Hours are counted back from now, not on the clock: hour 0 is the last 60 minutes, so the current
//! value always covers as much time as the past ones.
//!
//! ```text
//!  hours ago   168 … 2      1      0
//!              └── history ──┘   current
//! ```

use std::collections::BTreeMap;

use memecoin_core::{HypeInput, Series};

use crate::integrations::hyperliquid::DailyPrices;

/// Past hours compared with the last one: a week, so every hour of the day and every day count.
pub const HISTORY_HOURS: u32 = 7 * 24;
/// Creations are first counted per slot of 5 minutes, to see the holes.
pub const SLOT_MINUTES: u32 = 5;
pub const SLOTS_PER_HOUR: u32 = 60 / SLOT_MINUTES;

/// A value and how long ago it was measured, in slots or in hours. 0 = the current one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Aged {
    pub age: u32,
    pub value: u64,
}

/// `creations`: tokens created per slot; `volumes`: average volume of a token per hour.
pub fn hype_input(prices: DailyPrices, creations: &[Aged], volumes: &[Aged]) -> HypeInput {
    HypeInput {
        sol_price: Series {
            current: Some(prices.today),
            history: prices.past,
        },
        creations: series(&observed_hours(creations)),
        token_volume: series(volumes),
    }
}

/// Creations per hour, without the hours that were not observed from end to end. Pump.fun creates
/// tokens all the time: 5 minutes without any mean the worker was not listening.
fn observed_hours(slots: &[Aged]) -> Vec<Aged> {
    let mut hours: BTreeMap<u32, (u32, u64)> = BTreeMap::new();
    for slot in slots.iter().filter(|slot| slot.value > 0) {
        let (seen, total) = hours.entry(slot.age / SLOTS_PER_HOUR).or_default();
        *seen += 1;
        *total = total.saturating_add(slot.value);
    }
    hours
        .into_iter()
        .filter(|&(_, (seen, _))| seen == SLOTS_PER_HOUR)
        .map(|(age, (_, value))| Aged { age, value })
        .collect()
}

fn series(hours: &[Aged]) -> Series {
    Series {
        current: hours.iter().find(|hour| hour.age == 0).map(|h| h.value),
        history: hours
            .iter()
            .filter(|hour| (1..=HISTORY_HOURS).contains(&hour.age))
            .map(|hour| hour.value)
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `per_slot` creations in each slot of the given hour.
    fn full_hour(hour: u32, per_slot: u64) -> Vec<Aged> {
        let first = hour * SLOTS_PER_HOUR;
        (first..first + SLOTS_PER_HOUR)
            .map(|age| Aged {
                age,
                value: per_slot,
            })
            .collect()
    }

    fn creations(slots: &[Aged]) -> Series {
        hype_input(DailyPrices::default(), slots, &[]).creations
    }

    #[test]
    fn the_last_hour_is_compared_with_the_ones_before() {
        let slots = [full_hour(0, 10), full_hour(1, 5), full_hour(2, 1)].concat();
        let expected = Series {
            current: Some(120),
            history: vec![60, 12],
        };
        assert_eq!(creations(&slots), expected);
    }

    #[test]
    fn an_hour_with_a_hole_is_left_out_and_not_counted_as_calm() {
        let mut slots = [full_hour(0, 10), full_hour(1, 5), full_hour(2, 1)].concat();
        slots.remove(15); // one slot of hour 1
        assert_eq!(creations(&slots).history, [12]);
        slots.remove(0); // one slot of the last hour
        assert_eq!(creations(&slots).current, None);
        slots[0].value = 0; // a slot written 0 is a hole too
        assert_eq!(creations(&slots).current, None);
    }

    #[test]
    fn the_history_stops_after_a_week() {
        let slots = [full_hour(HISTORY_HOURS, 2), full_hour(HISTORY_HOURS + 1, 9)].concat();
        assert_eq!(creations(&slots).history, [24]);
    }

    #[test]
    fn prices_and_volumes_keep_their_place() {
        let prices = DailyPrices {
            today: 7,
            past: vec![5, 6],
        };
        let volumes = [Aged { age: 3, value: 40 }, Aged { age: 0, value: 0 }];
        let input = hype_input(prices, &[], &volumes);
        assert_eq!(
            (input.sol_price.current, input.sol_price.history),
            (Some(7), vec![5, 6])
        );
        // tokens that did not trade are a measure, not a hole
        assert_eq!(
            (input.token_volume.current, input.token_volume.history),
            (Some(0), vec![40])
        );
        assert_eq!(input.creations, Series::default());
    }
}
