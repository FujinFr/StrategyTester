// ÉCHAFAUDAGE — Voie B, catalogue OHLCV: trange, avgprice, medprice, typprice, wclprice, sar, ultosc, obv, ad, adosc, mfi.
//
// Every node is a LEAF reading the candles (no source). Each one is checked against:
//   - values computed BY HAND on a few bars,
//   - a naive oracle written from the indicator's definition (not from TA-Lib's code path),
//   - TA_xxx_Lookback, and the NaN warm-up,
//   - price / volume scale (powers of two: bit for bit),
//   - anti-look-ahead,
//   - the explicit refusals (cases TA-Lib would silently "fix").
// Build: make test-catalogue

#include "core/common_types/types.hpp"
#include "indicators/ad/ad_node.hpp"
#include "indicators/adosc/adosc_node.hpp"
#include "indicators/avgprice/avgprice_node.hpp"
#include "indicators/medprice/medprice_node.hpp"
#include "indicators/mfi/mfi_node.hpp"
#include "indicators/obv/obv_node.hpp"
#include "indicators/sar/sar_node.hpp"
#include "indicators/trange/trange_node.hpp"
#include "indicators/typprice/typprice_node.hpp"
#include "indicators/ultosc/ultosc_node.hpp"
#include "indicators/wclprice/wclprice_node.hpp"

#include <ta-lib/ta_libc.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <ctime>
#include <limits>
#include <memory>
#include <stdexcept>
#include <utility>
#include <vector>

namespace {

int checksRun = 0;
int checksFailed = 0;

void ok(bool condition, const char *what) {
    ++checksRun;
    if (condition) {
        std::printf("  [ok]   %s\n", what);
    } else {
        ++checksFailed;
        std::printf("  [FAIL] %s\n", what);
    }
}

// False on NaN, unlike fmax-style accumulation.
bool within(double got, double want, double tolerance) { return std::fabs(got - want) <= tolerance; }

const double kNaN = std::numeric_limits<double>::quiet_NaN();

// ---------------------------------------------------------------------------------------------- candles

st::Candle bar(double open, double high, double low, double close, double volume) {
    return st::Candle{0, open, high, low, close, volume};
}

// A candle series with real ranges (high > low on every bar), a trend, a sine and a varying volume.
// Prices are multiplied by priceScale, volumes by volumeScale (powers of two keep every product exact).
std::vector<st::Candle> makeCandles(int n, double priceScale, double volumeScale) {
    std::vector<st::Candle> candles;
    std::time_t t = 1577836800;
    for (int k = 0; k < n; ++k) {
        const double close = 100.0 + 0.2 * k + 8.0 * std::sin(k / 6.0);
        const double open = 100.0 + 0.2 * k + 8.0 * std::sin((k - 0.7) / 6.0);
        const double high = std::max(open, close) + 1.5 + 0.5 * std::sin(1.7 * k);
        const double low = std::min(open, close) - 1.5 - 0.5 * std::cos(1.3 * k);
        const double volume = 1000.0 + 300.0 * std::sin(k / 3.7) + 50.0 * (k % 5);
        candles.push_back(st::Candle{t, open * priceScale, high * priceScale, low * priceScale, close * priceScale,
                                     volume * volumeScale});
        t += 86400;
    }
    return candles;
}

// Prices reflected around 1000: an uptrend becomes a downtrend (high and low swap roles).
std::vector<st::Candle> mirrored(const std::vector<st::Candle> &candles) {
    std::vector<st::Candle> out;
    for (const st::Candle &c : candles) {
        out.push_back(st::Candle{c.time, 1000.0 - c.openPrice, 1000.0 - c.lowest, 1000.0 - c.highest, 1000.0 - c.closePrice, c.volume});
    }
    return out;
}

// Same candles with every bar from `from` on made 3x bigger (prices and volume): the future altered.
std::vector<st::Candle> futureTripled(std::vector<st::Candle> candles, int from) {
    for (size_t k = static_cast<size_t>(from); k < candles.size(); ++k) {
        candles[k].openPrice *= 3.0;
        candles[k].highest *= 3.0;
        candles[k].lowest *= 3.0;
        candles[k].closePrice *= 3.0;
        candles[k].volume *= 3.0;
    }
    return candles;
}

template <typename Fn>
bool throwsInvalid(Fn fn) {
    try {
        fn();
    } catch (const std::invalid_argument &) {
        return true;
    }
    return false;
}

// ---------------------------------------------------------------------------------------------- generic checks

// prepare() returns TA-Lib's own lookback, the warm-up is NaN, the first defined bar is finite.
void checkLookback(const char *name, st::ValueNode &node, const std::vector<st::Candle> &candles, int talibLookback) {
    char what[160];
    const int lookback = node.prepare(candles);
    std::snprintf(what, sizeof what, "%s: lookback = TA_%s_Lookback = %d", name, name, talibLookback);
    ok(lookback == talibLookback, what);
    bool warm = true;
    for (int i = 0; i < lookback; ++i) warm = warm && std::isnan(node.eval(candles, i));
    std::snprintf(what, sizeof what, "%s: NaN on every warm-up bar", name);
    ok(warm, what);
    bool defined = true;
    for (int i = lookback; i < static_cast<int>(candles.size()); ++i) defined = defined && std::isfinite(node.eval(candles, i));
    std::snprintf(what, sizeof what, "%s: finite from the lookback to the last bar", name);
    ok(defined, what);
}

// Altering the future must leave every past value unchanged.
template <typename Make>
void checkNoLookAhead(const char *name, Make make) {
    const std::vector<st::Candle> a = makeCandles(200, 1.0, 1.0);
    const std::vector<st::Candle> b = futureTripled(a, 150);
    auto na = make(), nb = make();
    (void)na->prepare(a);
    (void)nb->prepare(b);
    bool same = true;
    for (int i = 0; i < 150; ++i) {
        const double x = na->eval(a, i), y = nb->eval(b, i);
        same = same && ((std::isnan(x) && std::isnan(y)) || x == y);
    }
    char what[128];
    std::snprintf(what, sizeof what, "%s: changing bars 150+ leaves bars 0..149 unchanged", name);
    ok(same, what);
}

// Scaling prices by 2^p and volumes by 2^v scales the output by 2^(priceDegree*p + volumeDegree*v), bit for bit:
//   price-unit outputs (TRANGE, SAR, price transforms) degree (1, 0) · ratios (ULTOSC, MFI) (0, 0) · volume-unit sums (OBV, AD, ADOSC) (0, 1).
template <typename Make>
void checkScales(const char *name, Make make, int priceDegree, int volumeDegree) {
    const std::vector<st::Candle> base = makeCandles(200, 1.0, 1.0);
    auto reference = make();
    const int lookback = reference->prepare(base);
    bool all = lookback >= 0;
    for (int p : {-40, 10}) {
        for (int v : {-20, 12}) {
            const std::vector<st::Candle> scaled = makeCandles(200, std::ldexp(1.0, p), std::ldexp(1.0, v));
            auto node = make();
            (void)node->prepare(scaled);
            const double factor = std::ldexp(1.0, priceDegree * p + volumeDegree * v);
            for (int i = 0; i < 200; ++i) {
                const double want = reference->eval(base, i) * factor, got = node->eval(scaled, i);
                all = all && (i < lookback ? std::isnan(got) : want == got);
            }
        }
    }
    char what[160];
    std::snprintf(what, sizeof what, "%s: prices * 2^p, volumes * 2^v → output * 2^(%d*p + %d*v), bit for bit (p -40/10, v -20/12)", name,
                  priceDegree, volumeDegree);
    ok(all, what);
}

// every bar compared with a naive series (NaN before `from`), tolerance relative to the oracle's magnitude
void checkOracle(const char *what, st::ValueNode &node, const std::vector<st::Candle> &candles, const std::vector<double> &want, int from,
                 double relTolerance) {
    (void)node.prepare(candles);
    bool match = true;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        const double got = node.eval(candles, i);
        if (i < from) {
            match = match && std::isnan(got);
        } else {
            match = match && within(got, want[i], relTolerance * std::max(1.0, std::fabs(want[i])));
        }
    }
    ok(match, what);
}

// ---------------------------------------------------------------------------------------------- naive oracles

std::vector<double> naiveTrange(const std::vector<st::Candle> &c) {
    std::vector<double> out(c.size(), kNaN);
    for (size_t i = 1; i < c.size(); ++i) {
        const double prevClose = c[i - 1].closePrice;
        out[i] = std::max({c[i].highest - c[i].lowest, std::fabs(prevClose - c[i].highest), std::fabs(prevClose - c[i].lowest)});
    }
    return out;
}

// Ultimate Oscillator: BP = close - min(low, prevClose), TR = true range, average_k = sum BP / sum TR over k bars,
// UO = 100 * (4*avg(p1) + 2*avg(p2) + avg(p3)) / 7.
std::vector<double> naiveUltosc(const std::vector<st::Candle> &c, int p1, int p2, int p3) {
    const size_t n = c.size();
    std::vector<double> out(n, kNaN), bp(n, 0.0), tr = naiveTrange(c);
    for (size_t i = 1; i < n; ++i) bp[i] = c[i].closePrice - std::min(c[i].lowest, c[i - 1].closePrice);
    auto average = [&](size_t i, int period) {
        double a = 0.0, b = 0.0;
        for (size_t j = i + 1 - static_cast<size_t>(period); j <= i; ++j) {
            a += bp[j];
            b += tr[j];
        }
        return b > 0.0 ? a / b : 0.0; // TA-Lib: a zero true-range sum gives 0 for that window (the divisor 7 stays)
    };
    for (size_t i = static_cast<size_t>(p3); i < n; ++i) out[i] = 100.0 * (4.0 * average(i, p1) + 2.0 * average(i, p2) + average(i, p3)) / 7.0;
    return out;
}

std::vector<double> naiveObv(const std::vector<st::Candle> &c) {
    std::vector<double> out(c.size(), kNaN);
    double obv = c[0].volume;
    out[0] = obv;
    for (size_t i = 1; i < c.size(); ++i) {
        if (c[i].closePrice > c[i - 1].closePrice) obv += c[i].volume;
        if (c[i].closePrice < c[i - 1].closePrice) obv -= c[i].volume;
        out[i] = obv;
    }
    return out;
}

// Accumulation/Distribution: running sum of ((close-low) - (high-close)) / (high-low) * volume; a flat bar adds nothing.
std::vector<double> naiveAd(const std::vector<st::Candle> &c) {
    std::vector<double> out(c.size(), kNaN);
    double ad = 0.0;
    for (size_t i = 0; i < c.size(); ++i) {
        const double range = c[i].highest - c[i].lowest;
        if (range > 0.0) ad += ((c[i].closePrice - c[i].lowest) - (c[i].highest - c[i].closePrice)) / range * c[i].volume;
        out[i] = ad;
    }
    return out;
}

// Chaikin oscillator: EMA(fast) - EMA(slow) of the AD line, both seeded with the first AD value, k = 2/(p+1).
std::vector<double> naiveAdosc(const std::vector<st::Candle> &c, int fast, int slow) {
    const std::vector<double> ad = naiveAd(c);
    std::vector<double> out(c.size(), kNaN);
    double emaFast = ad[0], emaSlow = ad[0];
    for (size_t i = 1; i < c.size(); ++i) {
        emaFast += 2.0 / (fast + 1) * (ad[i] - emaFast);
        emaSlow += 2.0 / (slow + 1) * (ad[i] - emaSlow);
        if (static_cast<int>(i) >= std::max(fast, slow) - 1) out[i] = emaFast - emaSlow;
    }
    return out;
}

// Money Flow Index: raw flow = typical price * volume, positive when the typical price rose, negative when it fell,
// ignored when unchanged; MFI = 100 * positive / (positive + negative) over the last `period` bars (0 when no flow).
std::vector<double> naiveMfi(const std::vector<st::Candle> &c, int period) {
    const size_t n = c.size();
    std::vector<double> typical(n), pos(n, 0.0), neg(n, 0.0), out(n, kNaN);
    for (size_t i = 0; i < n; ++i) typical[i] = (c[i].highest + c[i].lowest + c[i].closePrice) / 3.0;
    for (size_t i = 1; i < n; ++i) {
        const double flow = typical[i] * c[i].volume;
        if (typical[i] > typical[i - 1]) pos[i] = flow;
        if (typical[i] < typical[i - 1]) neg[i] = flow;
    }
    for (size_t i = static_cast<size_t>(period); i < n; ++i) {
        double p = 0.0, q = 0.0;
        for (size_t j = i + 1 - static_cast<size_t>(period); j <= i; ++j) {
            p += pos[j];
            q += neg[j];
        }
        out[i] = p + q > 0.0 ? 100.0 * p / (p + q) : 0.0;
    }
    return out;
}

// Wilder's Parabolic SAR with TA-Lib's bootstrap: the first bar only seeds the extreme point; the initial direction is
// short when the downward move between bars 0 and 1 beats the upward one (-DM > 0), long otherwise.
std::vector<double> naiveSar(const std::vector<st::Candle> &c, double accel, double maxAf) {
    std::vector<double> out(c.size(), kNaN);
    const double diffUp = c[1].highest - c[0].highest, diffDown = c[0].lowest - c[1].lowest;
    bool isLong = !(diffDown > 0.0 && diffUp < diffDown);
    double af = accel, ep = isLong ? c[1].highest : c[1].lowest, sar = isLong ? c[0].lowest : c[0].highest;
    double newLow = c[1].lowest, newHigh = c[1].highest;
    for (size_t t = 1; t < c.size(); ++t) {
        const double prevLow = newLow, prevHigh = newHigh;
        newLow = c[t].lowest;
        newHigh = c[t].highest;
        auto capBelow = [&] { sar = std::min({sar, prevLow, newLow}); };  // long: SAR stays under yesterday's and today's low
        auto capAbove = [&] { sar = std::max({sar, prevHigh, newHigh}); }; // short: SAR stays over their highs
        if (isLong && newLow <= sar) {
            isLong = false;
            sar = ep;
            capAbove();
            out[t] = sar;
            af = accel;
            ep = newLow;
            sar += af * (ep - sar);
            capAbove();
        } else if (!isLong && newHigh >= sar) {
            isLong = true;
            sar = ep;
            capBelow();
            out[t] = sar;
            af = accel;
            ep = newHigh;
            sar += af * (ep - sar);
            capBelow();
        } else {
            out[t] = sar;
            if (isLong && newHigh > ep) {
                ep = newHigh;
                af = std::min(af + accel, maxAf);
            } else if (!isLong && newLow < ep) {
                ep = newLow;
                af = std::min(af + accel, maxAf);
            }
            sar += af * (ep - sar);
            if (isLong) {
                capBelow();
            } else {
                capAbove();
            }
        }
    }
    return out;
}

// ---------------------------------------------------------------------------------------------- tests

void testPriceTransforms() {
    std::printf("\n[1] AVGPRICE, MEDPRICE, TYPPRICE, WCLPRICE: no warm-up, plain formulas\n");
    const std::vector<st::Candle> candles = {bar(10, 14, 8, 12, 1), bar(11, 20, 9, 10, 1)};
    st::AvgpriceNode avg;
    st::MedpriceNode med;
    st::TyppriceNode typ;
    st::WclpriceNode wcl;
    ok(avg.prepare(candles) == 0 && med.prepare(candles) == 0 && typ.prepare(candles) == 0 && wcl.prepare(candles) == 0,
       "the four price transforms have lookback 0");
    ok(within(avg.eval(candles, 0), 11.0, 1e-12) && within(avg.eval(candles, 1), 12.5, 1e-12), "AVGPRICE = (o+h+l+c)/4: 11, 12.5");
    ok(within(med.eval(candles, 0), 11.0, 1e-12) && within(med.eval(candles, 1), 14.5, 1e-12), "MEDPRICE = (h+l)/2: 11, 14.5");
    ok(within(typ.eval(candles, 0), 34.0 / 3.0, 1e-12) && within(typ.eval(candles, 1), 13.0, 1e-12), "TYPPRICE = (h+l+c)/3: 34/3, 13");
    ok(within(wcl.eval(candles, 0), 11.5, 1e-12) && within(wcl.eval(candles, 1), 12.25, 1e-12), "WCLPRICE = (h+l+2c)/4: 11.5, 12.25");

    const std::vector<st::Candle> wavy = makeCandles(200, 1.0, 1.0);
    std::vector<double> wantAvg, wantMed, wantTyp, wantWcl;
    for (const st::Candle &c : wavy) {
        wantAvg.push_back((c.openPrice + c.highest + c.lowest + c.closePrice) / 4.0);
        wantMed.push_back((c.highest + c.lowest) / 2.0);
        wantTyp.push_back((c.highest + c.lowest + c.closePrice) / 3.0);
        wantWcl.push_back((c.highest + c.lowest + 2.0 * c.closePrice) / 4.0);
    }
    checkOracle("AVGPRICE = naive (o+h+l+c)/4 on every bar", avg, wavy, wantAvg, 0, 1e-12);
    checkOracle("MEDPRICE = naive (h+l)/2 on every bar", med, wavy, wantMed, 0, 1e-12);
    checkOracle("TYPPRICE = naive (h+l+c)/3 on every bar", typ, wavy, wantTyp, 0, 1e-12);
    checkOracle("WCLPRICE = naive (h+l+2c)/4 on every bar", wcl, wavy, wantWcl, 0, 1e-12);

    checkScales("AVGPRICE", [] { return std::make_unique<st::AvgpriceNode>(); }, 1, 0);
    checkScales("MEDPRICE", [] { return std::make_unique<st::MedpriceNode>(); }, 1, 0);
    checkScales("TYPPRICE", [] { return std::make_unique<st::TyppriceNode>(); }, 1, 0);
    checkScales("WCLPRICE", [] { return std::make_unique<st::WclpriceNode>(); }, 1, 0);
    checkNoLookAhead("AVGPRICE", [] { return std::make_unique<st::AvgpriceNode>(); });
    checkNoLookAhead("WCLPRICE", [] { return std::make_unique<st::WclpriceNode>(); });

    // the lookback of a one-bar series: bar 0 is already defined
    st::MedpriceNode one;
    ok(one.prepare({bar(1, 2, 1, 2, 1)}) == 0 && within(one.eval({bar(1, 2, 1, 2, 1)}, 0), 1.5, 1e-12), "MEDPRICE on a single bar: defined on bar 0");
}

void testTrange() {
    std::printf("\n[2] TRANGE\n");
    // TR = max(h-l, |prevClose-h|, |prevClose-l|)
    const std::vector<st::Candle> candles = {bar(9, 10, 8, 9, 1),     // bar 0: no previous close
                                             bar(10, 12, 9, 11, 1),   // max(3, |9-12|=3, |9-9|=0) = 3
                                             bar(11, 11, 7, 8, 1),    // max(4, |11-11|=0, |11-7|=4) = 4
                                             bar(14, 15, 13, 14, 1)}; // gap up: max(2, |8-15|=7, |8-13|=5) = 7
    st::TrangeNode tr;
    ok(tr.prepare(candles) == 1, "TRANGE: lookback 1 (needs the previous close)");
    ok(std::isnan(tr.eval(candles, 0)), "TRANGE: bar 0 is NaN");
    ok(within(tr.eval(candles, 1), 3.0, 1e-12) && within(tr.eval(candles, 2), 4.0, 1e-12) && within(tr.eval(candles, 3), 7.0, 1e-12),
       "TRANGE by hand: 3 (range), 4 (range), 7 (gap up from the previous close)");

    const std::vector<st::Candle> wavy = makeCandles(200, 1.0, 1.0);
    st::TrangeNode node;
    checkOracle("TRANGE = naive max(h-l, |pc-h|, |pc-l|) on every bar", node, wavy, naiveTrange(wavy), 1, 1e-12);
    st::TrangeNode forLookback;
    checkLookback("TRANGE", forLookback, wavy, TA_TRANGE_Lookback());
    checkScales("TRANGE", [] { return std::make_unique<st::TrangeNode>(); }, 1, 0);
    checkNoLookAhead("TRANGE", [] { return std::make_unique<st::TrangeNode>(); });

    st::TrangeNode few;
    ok(few.prepare({bar(1, 2, 1, 2, 1)}) == 1 && std::isnan(few.eval({bar(1, 2, 1, 2, 1)}, 0)), "TRANGE on a single bar: lookback 1, bar 0 NaN, no crash");
}

void testObv() {
    std::printf("\n[3] OBV\n");
    // closes 10,11,11,9,12 · volumes 100..500 → 100, +200, same close (unchanged), -400, +500
    const std::vector<st::Candle> candles = {bar(10, 10, 10, 10, 100), bar(10, 11, 10, 11, 200), bar(11, 11, 11, 11, 300), bar(11, 11, 9, 9, 400),
                                             bar(9, 12, 9, 12, 500)};
    st::ObvNode obv;
    ok(obv.prepare(candles) == 0, "OBV: lookback 0 (the first value is the first volume)");
    ok(within(obv.eval(candles, 0), 100.0, 1e-12) && within(obv.eval(candles, 1), 300.0, 1e-12) && within(obv.eval(candles, 2), 300.0, 1e-12) &&
           within(obv.eval(candles, 3), -100.0, 1e-12) && within(obv.eval(candles, 4), 400.0, 1e-12),
       "OBV by hand: 100, 300, 300 (close unchanged), -100, 400");

    const std::vector<st::Candle> wavy = makeCandles(200, 1.0, 1.0);
    st::ObvNode node;
    checkOracle("OBV = naive running volume signed by the close's direction on every bar", node, wavy, naiveObv(wavy), 0, 1e-12);
    st::ObvNode forLookback;
    checkLookback("OBV", forLookback, wavy, TA_OBV_Lookback());
    // OBV reads close only: the price scale does not matter at all, the volume scale carries through
    checkScales("OBV", [] { return std::make_unique<st::ObvNode>(); }, 0, 1);
    checkNoLookAhead("OBV", [] { return std::make_unique<st::ObvNode>(); });
}

void testAd() {
    std::printf("\n[4] AD\n");
    // bar 0: close at the high → +1 * 100 · bar 1: close at the low → -1 * 50 · bar 2: flat bar adds nothing · bar 3: close mid-range → 0
    const std::vector<st::Candle> candles = {bar(9, 10, 8, 10, 100), bar(11, 12, 10, 10, 50), bar(10, 10, 10, 10, 70), bar(12, 20, 10, 15, 10)};
    st::AdNode ad;
    ok(ad.prepare(candles) == 0, "AD: lookback 0");
    ok(within(ad.eval(candles, 0), 100.0, 1e-12) && within(ad.eval(candles, 1), 50.0, 1e-12) && within(ad.eval(candles, 2), 50.0, 1e-12) &&
           within(ad.eval(candles, 3), 50.0, 1e-12),
       "AD by hand: 100, 50, 50 (flat bar), 50 (close mid-range)");

    const std::vector<st::Candle> wavy = makeCandles(200, 1.0, 1.0);
    st::AdNode node;
    checkOracle("AD = naive cumulative money flow volume on every bar", node, wavy, naiveAd(wavy), 0, 1e-11);
    st::AdNode forLookback;
    checkLookback("AD", forLookback, wavy, TA_AD_Lookback());
    checkScales("AD", [] { return std::make_unique<st::AdNode>(); }, 0, 1);
    checkNoLookAhead("AD", [] { return std::make_unique<st::AdNode>(); });
}

void testAdosc() {
    std::printf("\n[5] ADOSC\n");
    // AD line = 100, 50, 50, 50 (same bars as [4]); fast 2 (k=2/3), slow 3 (k=1/2), both seeded with AD[0] = 100
    //   bar 1: fast 66.667, slow 75 · bar 2: fast 55.556, slow 62.5 → 50/9 - 12.5 = -6.9444 · lookback = max(fast, slow) - 1 = 2
    const std::vector<st::Candle> candles = {bar(9, 10, 8, 10, 100), bar(11, 12, 10, 10, 50), bar(10, 10, 10, 10, 70), bar(12, 20, 10, 15, 10)};
    st::AdoscNode node(2, 3);
    ok(node.prepare(candles) == 2, "ADOSC(2,3): lookback = max(fast, slow) - 1 = 2");
    ok(std::isnan(node.eval(candles, 1)), "ADOSC(2,3): bar 1 is NaN");
    ok(within(node.eval(candles, 2), 50.0 / 9.0 - 12.5, 1e-12), "ADOSC(2,3) by hand on bar 2: 50/9 - 12.5");

    const std::vector<st::Candle> wavy = makeCandles(200, 1.0, 1.0);
    for (const auto &[fast, slow] : {std::pair{3, 10}, std::pair{2, 3}, std::pair{5, 40}}) {
        st::AdoscNode n(fast, slow);
        char what[128];
        std::snprintf(what, sizeof what, "ADOSC(%d,%d) = naive EMA(fast) - EMA(slow) of the AD line on every bar", fast, slow);
        checkOracle(what, n, wavy, naiveAdosc(wavy, fast, slow), std::max(fast, slow) - 1, 1e-11);
    }
    st::AdoscNode forLookback(3, 10);
    checkLookback("ADOSC", forLookback, wavy, TA_ADOSC_Lookback(3, 10));
    checkScales("ADOSC", [] { return std::make_unique<st::AdoscNode>(3, 10); }, 0, 1);
    checkNoLookAhead("ADOSC", [] { return std::make_unique<st::AdoscNode>(3, 10); });

    ok(throwsInvalid([] { st::AdoscNode bad(10, 3); }), "ADOSC fast > slow → invalid_argument (TA-Lib would not warn)");
    ok(throwsInvalid([] { st::AdoscNode bad(5, 5); }), "ADOSC fast == slow → invalid_argument");
    ok(throwsInvalid([] { st::AdoscNode bad(1, 10); }), "ADOSC fast 1 → invalid_argument (TA-Lib minimum 2)");
    ok(!throwsInvalid([] { st::AdoscNode good(2, 3); }), "ADOSC(2,3) is accepted");
}

void testMfi() {
    std::printf("\n[6] MFI\n");
    // flat bars (h=l=c=typical price), volume 100: typical 10, 11, 12, 11, 11 → flows +1100, +1200, -1100, 0 (unchanged)
    const std::vector<st::Candle> candles = {bar(10, 10, 10, 10, 100), bar(11, 11, 11, 11, 100), bar(12, 12, 12, 12, 100),
                                             bar(11, 11, 11, 11, 100), bar(11, 11, 11, 11, 100)};
    st::MfiNode node(2);
    ok(node.prepare(candles) == 2, "MFI(2): lookback 2");
    ok(within(node.eval(candles, 2), 100.0, 1e-12), "MFI(2) bar 2 by hand: only inflows → 100");
    ok(within(node.eval(candles, 3), 100.0 * 1200.0 / 2300.0, 1e-12), "MFI(2) bar 3 by hand: 100 * 1200 / (1200 + 1100)");
    ok(within(node.eval(candles, 4), 0.0, 1e-12), "MFI(2) bar 4 by hand: only an outflow, then an unchanged price → 0");

    const std::vector<st::Candle> wavy = makeCandles(200, 1.0, 1.0);
    for (int period : {2, 14, 30}) {
        st::MfiNode n(period);
        char what[128];
        std::snprintf(what, sizeof what, "MFI(%d) = naive 100 * positive / (positive + negative) flow on every bar", period);
        checkOracle(what, n, wavy, naiveMfi(wavy, period), period, 1e-11);
    }
    // a tie in the typical price is no flow at all: typical 10, 11, 11 → MFI(2) on bar 2 = 100 (counted as an outflow it would be 50)
    const std::vector<st::Candle> tie = {bar(10, 10, 10, 10, 100), bar(11, 11, 11, 11, 100), bar(11, 11, 11, 11, 100)};
    st::MfiNode tieNode(2);
    ok(tieNode.prepare(tie) == 2 && within(tieNode.eval(tie, 2), 100.0, 1e-12), "MFI(2) with typical prices 10, 11, 11: 100 (an equal typical price is ignored, not an outflow)");
    st::MfiNode tieOracle(2);
    checkOracle("MFI(2) on the tied series = naive oracle (the tie adds no flow on either side)", tieOracle, tie, naiveMfi(tie, 2), 2, 1e-12);

    // bounded in [0, 100]
    st::MfiNode bounded(14);
    (void)bounded.prepare(wavy);
    bool inRange = true;
    for (int i = 14; i < 200; ++i) inRange = inRange && bounded.eval(wavy, i) >= 0.0 && bounded.eval(wavy, i) <= 100.0;
    ok(inRange, "MFI(14) stays within [0, 100]");

    // no volume at all: no flow, 0 (not NaN)
    std::vector<st::Candle> silent = makeCandles(60, 1.0, 1.0);
    for (st::Candle &c : silent) c.volume = 0.0;
    st::MfiNode noFlow(14);
    (void)noFlow.prepare(silent);
    bool zero = true;
    for (int i = 14; i < 60; ++i) zero = zero && noFlow.eval(silent, i) == 0.0;
    ok(zero, "MFI on a zero-volume series: exactly 0 on every defined bar (no 0/0)");

    st::MfiNode forLookback(14);
    checkLookback("MFI", forLookback, wavy, TA_MFI_Lookback(14));
    // a ratio of flows: neither the price scale nor the volume scale moves it
    checkScales("MFI", [] { return std::make_unique<st::MfiNode>(14); }, 0, 0);
    checkNoLookAhead("MFI", [] { return std::make_unique<st::MfiNode>(14); });

    ok(throwsInvalid([] { st::MfiNode bad(1); }), "MFI period 1 → invalid_argument (TA-Lib minimum 2)");
    ok(throwsInvalid([] { st::MfiNode bad(0); }), "MFI period 0 → invalid_argument");
    ok(!throwsInvalid([] { st::MfiNode good(2); }), "MFI period 2 is accepted");

    // boundaries: exactly `lookback` bars give no output, `lookback + 1` gives one, on the last bar
    const std::vector<st::Candle> k14 = makeCandles(14, 1.0, 1.0), k15 = makeCandles(15, 1.0, 1.0);
    st::MfiNode atLookback(14), oneMore(14);
    ok(atLookback.prepare(k14) == 14, "MFI(14) on 14 bars: lookback 14, no crash");
    bool allNan = true;
    for (int i = 0; i < 14; ++i) allNan = allNan && std::isnan(atLookback.eval(k14, i));
    ok(allNan, "MFI(14) on 14 bars: every bar NaN");
    ok(oneMore.prepare(k15) == 14 && std::isnan(oneMore.eval(k15, 13)) && std::isfinite(oneMore.eval(k15, 14)), "MFI(14) on 15 bars: one output, on the last bar");
}

void testUltosc() {
    std::printf("\n[7] ULTOSC\n");
    // close == high and low == previous close on every bar: buying pressure == true range → every average is 1 → 100
    std::vector<st::Candle> up = {bar(10, 10, 10, 10, 1)};
    std::vector<st::Candle> down = {bar(100, 100, 100, 100, 1)};
    for (int k = 1; k < 40; ++k) {
        const double u = 10.0 + k, d = 100.0 - k;
        up.push_back(bar(u - 1, u, u - 1, u, 1));       // low = previous close, close = high
        down.push_back(bar(d + 1, d + 1, d, d, 1));     // high = previous close, close = low
    }
    st::UltoscNode a(7, 14, 28), b(7, 14, 28);
    ok(a.prepare(up) == 28 && b.prepare(down) == 28, "ULTOSC(7,14,28): lookback = longest period = 28");
    bool full = true, empty = true;
    for (int i = 28; i < 40; ++i) {
        full = full && within(a.eval(up, i), 100.0, 1e-9);
        empty = empty && within(b.eval(down, i), 0.0, 1e-9);
    }
    ok(full, "ULTOSC when every close is at the high and every low at the previous close: 100");
    ok(empty, "ULTOSC when every close is at the low and every high at the previous close: 0");

    const std::vector<st::Candle> wavy = makeCandles(200, 1.0, 1.0);
    for (const auto &periods : {std::array<int, 3>{7, 14, 28}, std::array<int, 3>{1, 2, 3}, std::array<int, 3>{3, 5, 40}}) {
        st::UltoscNode n(periods[0], periods[1], periods[2]);
        char what[128];
        std::snprintf(what, sizeof what, "ULTOSC(%d,%d,%d) = naive 100 * (4*avg1 + 2*avg2 + avg3) / 7 on every bar", periods[0], periods[1], periods[2]);
        checkOracle(what, n, wavy, naiveUltosc(wavy, periods[0], periods[1], periods[2]), periods[2], 1e-12);
    }
    st::UltoscNode bounded(7, 14, 28);
    (void)bounded.prepare(wavy);
    bool inRange = true;
    for (int i = 28; i < 200; ++i) inRange = inRange && bounded.eval(wavy, i) >= 0.0 && bounded.eval(wavy, i) <= 100.0;
    ok(inRange, "ULTOSC stays within [0, 100]");

    st::UltoscNode forLookback(7, 14, 28);
    checkLookback("ULTOSC", forLookback, wavy, TA_ULTOSC_Lookback(7, 14, 28));
    checkScales("ULTOSC", [] { return std::make_unique<st::UltoscNode>(7, 14, 28); }, 0, 0);
    checkNoLookAhead("ULTOSC", [] { return std::make_unique<st::UltoscNode>(7, 14, 28); });

    // TA-Lib sorts the three periods: 28,14,7 would give the same numbers as 7,14,28. We refuse instead.
    ok(throwsInvalid([] { st::UltoscNode bad(28, 14, 7); }), "ULTOSC periods decreasing → invalid_argument (TA-Lib would sort them silently)");
    ok(throwsInvalid([] { st::UltoscNode bad(7, 28, 14); }), "ULTOSC periods not increasing (7,28,14) → invalid_argument");
    ok(throwsInvalid([] { st::UltoscNode bad(7, 7, 14); }), "ULTOSC period1 == period2 → invalid_argument (strictly increasing)");
    ok(throwsInvalid([] { st::UltoscNode bad(7, 14, 14); }), "ULTOSC period2 == period3 → invalid_argument");
    ok(throwsInvalid([] { st::UltoscNode bad(0, 14, 28); }), "ULTOSC period 0 → invalid_argument");
    ok(!throwsInvalid([] { st::UltoscNode good(1, 2, 3); }), "ULTOSC(1,2,3) is accepted (TA-Lib minimum is 1)");
}

void testSar() {
    std::printf("\n[8] SAR\n");
    // highs 10..15, lows 9..14: a steady uptrend, long from the start. sar0 = low[0] = 9, ep = high[1] = 11, af = 0.02
    //   bar 1: out 9 · high 11 is not above ep → af 0.02 → sar = 9 + 0.02 * (11 - 9) = 9.04
    //   bar 2: out 9.04 · high 12 > ep → ep 12, af 0.04 → sar = 9.04 + 0.04 * (12 - 9.04) = 9.1584
    //   bar 3: out 9.1584
    std::vector<st::Candle> trend;
    for (int k = 0; k < 6; ++k) trend.push_back(bar(9.5 + k, 10.0 + k, 9.0 + k, 9.5 + k, 1));
    st::SarNode sar(0.02, 0.2);
    ok(sar.prepare(trend) == 1, "SAR: lookback 1");
    ok(std::isnan(sar.eval(trend, 0)), "SAR: bar 0 is NaN");
    ok(within(sar.eval(trend, 1), 9.0, 1e-12) && within(sar.eval(trend, 2), 9.04, 1e-12) && within(sar.eval(trend, 3), 9.1584, 1e-12),
       "SAR by hand on a steady uptrend: 9, 9.04, 9.1584");

    // a reversal: after the uptrend, a bar whose low falls under the SAR flips it to the extreme point
    std::vector<st::Candle> flip = trend;
    flip.push_back(bar(5, 6, 4, 5, 1));     // bar 6: low 4 <= SAR (~9.3) → switch to short, SAR = the extreme point = highest high of the trend (15)
    flip.push_back(bar(4, 5, 3, 4, 1));     // bar 7: SAR stays at 15 (never below the highest high of the bars before it)
    flip.push_back(bar(3, 4.5, 2, 3, 1));   // bar 8: new extreme low 3 → af reset to 0.02 then +0.02 = 0.04: 15 + 0.04 * (3 - 15) = 14.52
    st::SarNode flipNode(0.02, 0.2);
    (void)flipNode.prepare(flip);
    ok(within(flipNode.eval(flip, 6), 15.0, 1e-12), "SAR after the low pierces it: flips to the highest high of the trend, 15");
    ok(within(flipNode.eval(flip, 7), 15.0, 1e-12), "SAR bar 7: still 15 (TA-Lib's value, checked against the real library)");
    ok(within(flipNode.eval(flip, 8), 14.52, 1e-12), "SAR bar 8: 14.52 (extreme point 3, acceleration back to 0.04)");

    const std::vector<st::Candle> wavy = makeCandles(200, 1.0, 1.0);
    const std::vector<st::Candle> down = mirrored(wavy);
    for (const auto &[accel, maxAf] : {std::pair{0.02, 0.2}, std::pair{0.05, 0.1}, std::pair{0.1, 0.1}}) {
        char what[160];
        st::SarNode up(accel, maxAf), dn(accel, maxAf);
        std::snprintf(what, sizeof what, "SAR(%.2f,%.2f) = naive Wilder SAR on every bar (uptrend start)", accel, maxAf);
        checkOracle(what, up, wavy, naiveSar(wavy, accel, maxAf), 1, 1e-12);
        std::snprintf(what, sizeof what, "SAR(%.2f,%.2f) = naive Wilder SAR on every bar (downtrend start: initial direction short)", accel, maxAf);
        checkOracle(what, dn, down, naiveSar(down, accel, maxAf), 1, 1e-12);
    }
    st::SarNode forLookback(0.02, 0.2);
    checkLookback("SAR", forLookback, wavy, TA_SAR_Lookback(0.02, 0.2));
    checkScales("SAR", [] { return std::make_unique<st::SarNode>(0.02, 0.2); }, 1, 0);
    checkNoLookAhead("SAR", [] { return std::make_unique<st::SarNode>(0.02, 0.2); });

    // TA-Lib lowers acceleration to maximum when acceleration > maximum. We refuse instead.
    // the refused value is written with full precision: 1.0000001 is not reported as "1"
    {
        std::string message;
        try {
            st::SarNode bad(1.0000001, 1.0);
        } catch (const std::invalid_argument &e) {
            message = e.what();
        }
        ok(message.find("got 1.0000001") != std::string::npos, "SAR acceleration 1.0000001: the message names the exact value");
    }
    ok(throwsInvalid([] { st::SarNode bad(0.5, 0.1); }), "SAR acceleration > maximum → invalid_argument (TA-Lib would lower it silently)");
    ok(!throwsInvalid([] { st::SarNode good(0.2, 0.2); }), "SAR acceleration == maximum is accepted");
    ok(throwsInvalid([] { st::SarNode bad(0.0, 0.2); }), "SAR acceleration 0 → invalid_argument (schema: > 0)");
    ok(throwsInvalid([] { st::SarNode bad(0.02, 0.0); }), "SAR maximum 0 → invalid_argument");
    ok(throwsInvalid([] { st::SarNode bad(0.02, 1.5); }), "SAR maximum > 1 → invalid_argument (schema: <= 1)");
    ok(throwsInvalid([] { st::SarNode bad(std::numeric_limits<double>::quiet_NaN(), 0.2); }), "SAR acceleration NaN → invalid_argument");
    ok(throwsInvalid([] { st::SarNode bad(0.02, std::numeric_limits<double>::infinity()); }), "SAR maximum infinity → invalid_argument");

    st::SarNode few(0.02, 0.2);
    ok(few.prepare({bar(1, 2, 1, 2, 1)}) == 1 && std::isnan(few.eval({bar(1, 2, 1, 2, 1)}, 0)), "SAR on a single bar: lookback 1, bar 0 NaN, no crash");
}

// n right at the lookback: no output at all, then exactly one on the last bar (TA-Lib gives nb = 0 then nb = 1)
template <typename Make>
void checkBoundary(const char *name, Make make, int lookback) {
    char what[160];
    const std::vector<st::Candle> atLookback = makeCandles(lookback, 1.0, 1.0), oneMore = makeCandles(lookback + 1, 1.0, 1.0);
    auto a = make(), b = make();
    bool noOutput = a->prepare(atLookback) == lookback;
    for (int i = 0; i < lookback; ++i) noOutput = noOutput && std::isnan(a->eval(atLookback, i));
    std::snprintf(what, sizeof what, "%s on %d bars (= lookback): lookback %d, every bar NaN, no crash", name, lookback, lookback);
    ok(noOutput, what);
    bool oneOutput = b->prepare(oneMore) == lookback;
    for (int i = 0; i < lookback; ++i) oneOutput = oneOutput && std::isnan(b->eval(oneMore, i));
    oneOutput = oneOutput && std::isfinite(b->eval(oneMore, lookback));
    std::snprintf(what, sizeof what, "%s on %d bars (lookback + 1): one finite output, on the last bar", name, lookback + 1);
    ok(oneOutput, what);
}

// no candle at all: prepare must not read anything nor crash
template <typename Make>
void checkEmpty(const char *name, Make make) {
    char what[128];
    auto node = make();
    const int lookback = node->prepare({});
    std::snprintf(what, sizeof what, "%s on 0 candles: prepare returns a lookback >= 0, no crash", name);
    ok(lookback >= 0, what);
}

void testBoundaries() {
    std::printf("\n[9] n at the lookback, and no candle at all\n");
    checkBoundary("TRANGE", [] { return std::make_unique<st::TrangeNode>(); }, 1);
    checkBoundary("ULTOSC(7,14,28)", [] { return std::make_unique<st::UltoscNode>(7, 14, 28); }, 28);
    checkBoundary("ADOSC(3,10)", [] { return std::make_unique<st::AdoscNode>(3, 10); }, 9);
    checkBoundary("SAR", [] { return std::make_unique<st::SarNode>(0.02, 0.2); }, 1);
    checkBoundary("MFI(14)", [] { return std::make_unique<st::MfiNode>(14); }, 14);

    checkEmpty("TRANGE", [] { return std::make_unique<st::TrangeNode>(); });
    checkEmpty("AVGPRICE", [] { return std::make_unique<st::AvgpriceNode>(); });
    checkEmpty("MEDPRICE", [] { return std::make_unique<st::MedpriceNode>(); });
    checkEmpty("TYPPRICE", [] { return std::make_unique<st::TyppriceNode>(); });
    checkEmpty("WCLPRICE", [] { return std::make_unique<st::WclpriceNode>(); });
    checkEmpty("SAR", [] { return std::make_unique<st::SarNode>(0.02, 0.2); });
    checkEmpty("ULTOSC", [] { return std::make_unique<st::UltoscNode>(7, 14, 28); });
    checkEmpty("OBV", [] { return std::make_unique<st::ObvNode>(); });
    checkEmpty("AD", [] { return std::make_unique<st::AdNode>(); });
    checkEmpty("ADOSC", [] { return std::make_unique<st::AdoscNode>(3, 10); });
    checkEmpty("MFI", [] { return std::make_unique<st::MfiNode>(14); });
}

// 40 flat bars (high = low = close = 50, volume 1000): every denominator is zero, nothing may turn into NaN.
// Values are the ones the real TA-Lib returns (checked by the reviewer against libta-lib.a).
void testFlatSeries() {
    std::printf("\n[10] flat series and zero volume: no 0/0\n");
    std::vector<st::Candle> flat;
    for (int k = 0; k < 40; ++k) flat.push_back(bar(50, 50, 50, 50, 1000));

    auto allEqual = [&](st::ValueNode &node, int from, double want) {
        const int lookback = node.prepare(flat);
        bool good = lookback <= from;
        for (int i = 0; i < from; ++i) good = good && std::isnan(node.eval(flat, i)) == (i < lookback);
        for (int i = from; i < 40; ++i) good = good && node.eval(flat, i) == want;
        return good;
    };
    st::TrangeNode tr;
    ok(allEqual(tr, 1, 0.0), "flat series: TRANGE = 0 from bar 1");
    st::UltoscNode ult(7, 14, 28);
    ok(allEqual(ult, 28, 0.0), "flat series: ULTOSC = 0 from bar 28 (not NaN: a zero true-range sum gives 0)");
    st::MfiNode mfi(14);
    ok(allEqual(mfi, 14, 0.0), "flat series: MFI(14) = 0 from bar 14 (no flow, not NaN)");
    st::AdNode ad;
    ok(allEqual(ad, 0, 0.0), "flat series: AD = 0 everywhere (a flat bar adds nothing)");
    st::AdoscNode adosc(3, 10);
    ok(allEqual(adosc, 9, 0.0), "flat series: ADOSC(3,10) = 0 from bar 9");
    st::SarNode sar(0.02, 0.2);
    ok(allEqual(sar, 1, 50.0), "flat series: SAR constant at 50 from bar 1");
    st::ObvNode obv;
    ok(allEqual(obv, 0, 1000.0), "flat series: OBV constant at the first volume, 1000, from bar 0");
    st::AvgpriceNode avg;
    st::MedpriceNode med;
    st::TyppriceNode typ;
    st::WclpriceNode wcl;
    ok(allEqual(avg, 0, 50.0) && allEqual(med, 0, 50.0) && allEqual(typ, 0, 50.0) && allEqual(wcl, 0, 50.0), "flat series: the four price transforms = 50");

    // wavy prices but no volume at all
    std::vector<st::Candle> silent = makeCandles(80, 1.0, 1.0);
    for (st::Candle &c : silent) c.volume = 0.0;
    auto zeroEverywhere = [&](st::ValueNode &node, int from) {
        const int lookback = node.prepare(silent);
        bool good = lookback == from;
        for (int i = from; i < 80; ++i) good = good && node.eval(silent, i) == 0.0;
        return good;
    };
    st::AdNode adSilent;
    st::ObvNode obvSilent;
    st::AdoscNode adoscSilent(3, 10);
    ok(zeroEverywhere(adSilent, 0), "zero volume on wavy prices: AD = 0 everywhere");
    ok(zeroEverywhere(obvSilent, 0), "zero volume on wavy prices: OBV = 0 everywhere");
    ok(zeroEverywhere(adoscSilent, 9), "zero volume on wavy prices: ADOSC = 0 from its lookback");
}

} // namespace

int main() {
    ok(TA_Initialize() == TA_SUCCESS, "TA_Initialize");
    testPriceTransforms();
    testTrange();
    testObv();
    testAd();
    testAdosc();
    testMfi();
    testUltosc();
    testSar();
    testBoundaries();
    testFlatSeries();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
