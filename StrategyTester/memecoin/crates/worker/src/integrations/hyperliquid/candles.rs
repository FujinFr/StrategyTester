//! What Hyperliquid's candles say of the price of SOL.

use chrono::{DateTime, Utc};
use serde::Deserialize;

/// Prices are kept as integers, in millionths of a dollar.
const MICROS_PER_DOLLAR: f64 = 1_000_000.0;

/// Closing prices, in millionths of a dollar.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct DailyPrices {
    /// The latest price of the day in progress.
    pub today: u64,
    /// One price per finished day, never empty.
    pub past: Vec<u64>,
}

/// One candle. The other fields are not read.
#[derive(Deserialize)]
struct Candle {
    /// First and last millisecond of the day.
    #[serde(rename = "t")]
    opens_at: i64,
    #[serde(rename = "T")]
    closes_at: i64,
    #[serde(rename = "c")]
    close: String,
}

/// `None` when the answer is not a list of candles with valid prices, today and at least one day before:
/// the first seconds of a day may have no candle yet, and a report without a price must not replace a good one.
pub fn parse_candles(body: &str, now: DateTime<Utc>) -> Option<DailyPrices> {
    let candles: Vec<Candle> = serde_json::from_str(body).ok()?;
    let now: i64 = now.timestamp_millis();
    let (mut today, mut past) = (None, Vec::new());
    for candle in candles {
        let price: u64 = micros(&candle.close)?;
        if candle.closes_at < now {
            past.push(price);
        } else if candle.opens_at <= now {
            today = Some(price);
        }
    }
    let today: u64 = today?;
    (!past.is_empty()).then_some(DailyPrices { today, past })
}

/// "61.354" → 61 354 000. `None` when it is not a price.
fn micros(price: &str) -> Option<u64> {
    let micros = (price.parse::<f64>().ok()? * MICROS_PER_DOLLAR).round();
    // 2^53: above it, a float no longer holds every integer
    (1.0..=9_007_199_254_740_992.0)
        .contains(&micros)
        .then_some(micros as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Two days as Hyperliquid sends them (2026-12-27 and 2026-12-28).
    const TWO_DAYS: &str = r#"[
        {"t":1798329600000,"T":1798415999999,"s":"SOL","i":"1d","o":"59.922","c":"59.744","h":"61.313","l":"59.188","v":"1661543.74","n":57415},
        {"t":1798416000000,"T":1798502399999,"s":"SOL","i":"1d","o":"59.726","c":"58.75","h":"60.086","l":"58.029","v":"816455.74","n":34375}
    ]"#;

    fn at(millis: i64) -> DateTime<Utc> {
        DateTime::from_timestamp_millis(millis).unwrap()
    }

    #[test]
    fn the_day_in_progress_is_kept_apart_from_the_finished_ones() {
        for now in [
            1_798_468_620_123,
            // first and last millisecond of the second day
            1_798_416_000_000,
            1_798_502_399_999,
        ] {
            let prices = parse_candles(TWO_DAYS, at(now)).unwrap();
            let expected = DailyPrices {
                today: 58_750_000,
                past: vec![59_744_000],
            };
            assert_eq!(prices, expected, "at {now}");
        }
    }

    #[test]
    fn no_price_today_or_none_before_is_no_answer() {
        assert_eq!(parse_candles("[]", at(0)), None);
        // the next day has no candle yet
        assert_eq!(parse_candles(TWO_DAYS, at(1_798_502_400_000)), None);
        // the first day has none before it
        assert_eq!(parse_candles(TWO_DAYS, at(1_798_415_999_999)), None);
    }

    #[test]
    fn anything_else_is_refused() {
        for body in ["", "null", "{}", "[{}]", "<html>"] {
            assert_eq!(parse_candles(body, at(0)), None, "{body}");
        }
        for close in ["", "abc", "NaN", "inf", "-1", "0", "1e300"] {
            let body = format!(r#"[{{"t":0,"T":1,"c":"{close}"}}]"#);
            assert_eq!(parse_candles(&body, at(2)), None, "{close}");
        }
    }
}
