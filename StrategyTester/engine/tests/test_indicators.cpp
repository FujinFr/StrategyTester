// ÉCHAFAUDAGE — Voie B step 4: indicator nodes (SMA, EMA, RSI, ATR via TA-Lib).
//
// Each indicator is checked against values computed BY HAND on a few bars,
// plus its lookback and its invariance to the price scale.
// Build: make test-indicators

#include "core/common_types/types.hpp"
#include "indicators/atr/atr_node.hpp"
#include "indicators/natr/natr_node.hpp"
#include "indicators/adx/adx_node.hpp"
#include "indicators/adxr/adxr_node.hpp"
#include "indicators/cci/cci_node.hpp"
#include "indicators/willr/willr_node.hpp"
#include "indicators/dx/dx_node.hpp"
#include "indicators/ema/ema_node.hpp"
#include "indicators/cmo/cmo_node.hpp"
#include "indicators/dema/dema_node.hpp"
#include "indicators/kama/kama_node.hpp"
#include "indicators/linearreg/linearreg_node.hpp"
#include "indicators/max/max_node.hpp"
#include "indicators/min/min_node.hpp"
#include "indicators/mom/mom_node.hpp"
#include "indicators/roc/roc_node.hpp"
#include "indicators/rocp/rocp_node.hpp"
#include "indicators/stddev/stddev_node.hpp"
#include "indicators/sum/sum_node.hpp"
#include "indicators/tema/tema_node.hpp"
#include "indicators/trima/trima_node.hpp"
#include "indicators/trix/trix_node.hpp"
#include "indicators/wma/wma_node.hpp"
#include "indicators/rsi/rsi_node.hpp"
#include "indicators/sma/sma_node.hpp"
#include "rules/values/field/field_node.hpp"

#include <cmath>
#include <cstdio>
#include <ctime>
#include <memory>
#include <stdexcept>
#include <vector>

namespace {

// Naive oracle: plain mean of the `period` values ending at i (fresh sum, no rolling).
double naiveSma(const std::vector<double> &v, int i, int period) {
    double total = 0.0;
    for (int k = i - period + 1; k <= i; ++k) total += v[k];
    return total / period;
}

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

void near(double got, double want, const char *what) {
    ok(std::fabs(got - want) <= 1e-12 * std::fmax(1.0, std::fabs(want)), what);
}

std::vector<st::Candle> candlesFromCloses(const std::vector<double> &closes) {
    std::vector<st::Candle> candles;
    std::time_t t = 1577836800;
    for (double c : closes) {
        candles.push_back(st::Candle{t, c, c, c, c, 1000.0});
        t += 86400;
    }
    return candles;
}

std::unique_ptr<st::ValueNode> close() {
    return std::make_unique<st::FieldNode>(st::Field::Close);
}

void testEmaHandValues() {
    std::printf("\n[1] EmaNode (TA_EMA), hand-computed\n");
    // period 2 → alpha = 2/3, seed = (2+4)/2 = 3
    // bar2: 3 + 2/3*(6-3) = 5 · bar3: 5 + 2/3*(8-5) = 7 · bar4: 7 + 2/3*(4-7) = 5
    const std::vector<st::Candle> candles = candlesFromCloses({2, 4, 6, 8, 4});
    st::EmaNode e(close(), 2);
    ok(e.prepare(candles) == 1, "lookback of EMA(close,2) is 1 (outBegIdx re-placed)");
    ok(std::isnan(e.eval(candles, 0)), "bar 0 is NaN (warm-up)");
    near(e.eval(candles, 1), 3.0, "bar 1 = SMA seed 3");
    near(e.eval(candles, 2), 5.0, "bar 2 = 5");
    near(e.eval(candles, 3), 7.0, "bar 3 = 7");
    near(e.eval(candles, 4), 5.0, "bar 4 = 5 (follows the drop)");

    // linear series 1..10, period 3 (alpha 1/2): the EMA lags by exactly one bar
    std::vector<double> linear;
    for (int k = 1; k <= 10; ++k) linear.push_back(k);
    const std::vector<st::Candle> lc = candlesFromCloses(linear);
    st::EmaNode l(close(), 3);
    ok(l.prepare(lc) == 2, "lookback of EMA(close,3) is 2");
    bool lagged = true;
    for (int k = 2; k < 10; ++k) lagged = lagged && std::fabs(l.eval(lc, k) - k) < 1e-12;
    ok(lagged, "linear 1..10, period 3: ema[k] = k");
}

void testSmaVsOracle() {
    std::printf("\n[1b] SmaNode (TA_SMA) vs naive oracle (outBegIdx trap)\n");
    std::vector<double> closes;
    for (int k = 0; k < 120; ++k) closes.push_back(50.0 + 10.0 * std::sin(k / 5.0) + 0.1 * k);
    const std::vector<st::Candle> candles = candlesFromCloses(closes);
    st::SmaNode node(close(), 14);
    ok(node.prepare(candles) == 13, "lookback of SMA(close,14) is 13");
    ok(std::isnan(node.eval(candles, 12)), "bar 12 is NaN");
    bool match = true;
    for (int i = 13; i < 120; ++i) match = match && std::fabs(node.eval(candles, i) - naiveSma(closes, i, 14)) <= 1e-12 * closes[i];
    ok(match, "every bar equals the naive SMA: no index shift");
}

void testEmaNode() {
    std::printf("\n[2] EmaNode\n");
    const std::vector<st::Candle> candles = candlesFromCloses({2, 4, 6, 8, 4});

    st::EmaNode node(close(), 2);
    ok(node.prepare(candles) == 1, "lookback of EMA(close,2) is 1");
    near(node.eval(candles, 4), 5.0, "eval at bar 4 = 5");

    // EMA(SMA(close,2),2): SMA = [NaN,3,5,7,6] → EMA starts at bar 1:
    // seed (3+5)/2 = 4 at bar 2 · bar3: 4 + 2/3*(7-4) = 6 · bar4: 6 + 2/3*(6-6) = 6
    st::EmaNode nested(std::make_unique<st::SmaNode>(close(), 2), 2);
    ok(nested.prepare(candles) == 2, "EMA(SMA) lookback is a SUM: 1 + 1");
    ok(std::isnan(nested.eval(candles, 1)), "nested: NaN before its lookback");
    near(nested.eval(candles, 2), 4.0, "nested: seed skips the source's NaN");
    near(nested.eval(candles, 3), 6.0, "nested: bar 3 = 6");
    near(nested.eval(candles, 4), 6.0, "nested: bar 4 = 6");
}

void testEmaScaleInvariance() {
    std::printf("\n[3] EmaNode, price scale\n");
    std::vector<double> closes, tiny;
    for (int k = 0; k < 200; ++k) {
        const double c = 100.0 * (1.0 + 0.05 * std::sin(k / 7.0));
        closes.push_back(c);
        tiny.push_back(c / 1048576.0); // power of two: exact scaling
    }
    const std::vector<st::Candle> a = candlesFromCloses(closes);
    const std::vector<st::Candle> b = candlesFromCloses(tiny);
    st::EmaNode na(close(), 20), nb(close(), 20);
    ok(na.prepare(a) == nb.prepare(b), "same lookback whatever the scale");

    bool scaled = true;
    for (int i = 19; i < 200; ++i) scaled = scaled && na.eval(a, i) / 1048576.0 == nb.eval(b, i);
    ok(scaled, "EMA of prices / 2^20 = EMA / 2^20, bit for bit");
}

void testRsiHandValues() {
    std::printf("\n[4] RsiNode (TA_RSI, Wilder), hand-computed\n");
    // closes 1,2,3,2,3,4 · period 2 · changes +1 +1 -1 +1 +1
    // bar2 seed: avgGain (1+1)/2 = 1, avgLoss 0     → RSI 100 (no loss)
    // bar3 (-1): gain (1*1+0)/2 = .5, loss (0+1)/2 = .5   → 50
    // bar4 (+1): gain (.5+1)/2 = .75, loss .5/2 = .25     → 75
    // bar5 (+1): gain (.75+1)/2 = .875, loss .125         → 87.5
    const std::vector<st::Candle> candles = candlesFromCloses({1, 2, 3, 2, 3, 4});
    st::RsiNode rsi(close(), 2);
    ok(rsi.prepare(candles) == 2, "lookback of RSI(close,2) is 2 (= period: first change needs a bar)");
    ok(std::isnan(rsi.eval(candles, 1)), "bar 1 is NaN");
    near(rsi.eval(candles, 2), 100.0, "bar 2 = 100 (only gains)");
    near(rsi.eval(candles, 3), 50.0, "bar 3 = 50");
    near(rsi.eval(candles, 4), 75.0, "bar 4 = 75");
    near(rsi.eval(candles, 5), 87.5, "bar 5 = 87.5");

    st::RsiNode nested(std::make_unique<st::SmaNode>(close(), 2), 2);
    ok(nested.prepare(candles) == 1 + 2, "RSI(SMA(close,2),2) lookback is a SUM: 3");
    ok(std::isnan(nested.eval(candles, 2)) && !std::isnan(nested.eval(candles, 3)),
       "nested RSI defined exactly from bar 3");

    bool threw = false;
    try { st::RsiNode bad(close(), 1); } catch (const std::invalid_argument &) { threw = true; }
    ok(threw, "period 1 → invalid_argument (TA_RSI needs >= 2)");

    // too few candles: nothing computed, lookback still exact for RuleStrategy's guard
    const std::vector<st::Candle> few = candlesFromCloses({1, 2});
    st::RsiNode shortRsi(close(), 14);
    ok(shortRsi.prepare(few) == 14, "too few candles: lookback still 14, no crash");
}

void testRsiScaleInvariance() {
    std::printf("\n[5] RsiNode, price scale (memecoin prices)\n");
    std::vector<double> closes, tiny;
    for (int k = 0; k < 200; ++k) {
        const double c = 100.0 * (1.0 + 0.05 * std::sin(k / 7.0));
        closes.push_back(c);
        tiny.push_back(c * std::ldexp(1.0, -40)); // ~1e-10: exact power-of-two scaling
    }
    const std::vector<st::Candle> a = candlesFromCloses(closes);
    const std::vector<st::Candle> b = candlesFromCloses(tiny);
    st::RsiNode ra(close(), 14), rb(close(), 14);
    ok(ra.prepare(a) == rb.prepare(b), "same lookback whatever the scale");
    double worst = 0.0;
    for (int i = 14; i < 200; ++i) worst = std::fmax(worst, std::fabs(ra.eval(a, i) - rb.eval(b, i)));
    std::printf("  worst |RSI(normal) - RSI(prices * 2^-40)| = %g\n", worst);
    ok(worst < 1e-9, "RSI of prices * 2^-40 = RSI of prices");
}

void testAtrHandValues() {
    std::printf("\n[6] AtrNode (TA_ATR, Wilder), hand-computed\n");
    // bar  h   l   c    TR = max(h-l, |h-prevC|, |l-prevC|)
    //  0  10   8   9    -
    //  1  11   9  10    max(2, 2, 0) = 2
    //  2  12   9  11    max(3, 2, 1) = 3
    //  3  11  10  10    max(1, 0, 1) = 1
    //  4  15  14 14.5   max(1, 5, 4) = 5   ← gap: h-l alone would say 1
    // period 2: bar2 seed (2+3)/2 = 2.5 · bar3 (2.5+1)/2 = 1.75 · bar4 (1.75+5)/2 = 3.375
    const double hlc[5][3] = {{10, 8, 9}, {11, 9, 10}, {12, 9, 11}, {11, 10, 10}, {15, 14, 14.5}};
    std::vector<st::Candle> candles;
    std::time_t t = 1577836800;
    for (const auto &b : hlc) {
        candles.push_back(st::Candle{t, b[2], b[0], b[1], b[2], 1000.0});
        t += 86400;
    }
    st::AtrNode atr(2);
    ok(atr.prepare(candles) == 2, "lookback of ATR(2) is 2 (first TR needs a previous close)");
    ok(std::isnan(atr.eval(candles, 1)), "bar 1 is NaN");
    near(atr.eval(candles, 2), 2.5, "bar 2 = 2.5 (mean of the first 2 TR)");
    near(atr.eval(candles, 3), 1.75, "bar 3 = 1.75");
    near(atr.eval(candles, 4), 3.375, "bar 4 = 3.375 (the gap counts)");

    bool threw = false;
    try { st::AtrNode bad(0); } catch (const std::invalid_argument &) { threw = true; }
    ok(threw, "period 0 → invalid_argument");

    st::AtrNode longAtr(14);
    ok(longAtr.prepare(candles) == 14, "too few candles: lookback still 14, no crash");

    // ATR as a SOURCE: SMA(ATR(2),2) → lookback in series 2 + 1, value (2.5+1.75)/2 at bar 3
    st::SmaNode smoothed(std::make_unique<st::AtrNode>(2), 2);
    ok(smoothed.prepare(candles) == 3, "SMA(ATR(2),2) lookback is a SUM: 3");
    near(smoothed.eval(candles, 3), 2.125, "SMA(ATR) at bar 3 = 2.125");
}

void testAtrScale() {
    std::printf("\n[7] AtrNode, price scale: ATR is in price units, it scales WITH the price\n");
    std::vector<st::Candle> a, b;
    const double s = std::ldexp(1.0, -40);
    for (int k = 0; k < 200; ++k) {
        const double c = 100.0 * (1.0 + 0.05 * std::sin(k / 7.0));
        const double h = c * 1.01, l = c * 0.98;
        a.push_back(st::Candle{1577836800 + k * 86400L, c, h, l, c, 1000.0});
        b.push_back(st::Candle{1577836800 + k * 86400L, c * s, h * s, l * s, c * s, 1000.0});
    }
    st::AtrNode na(14), nb(14);
    ok(na.prepare(a) == nb.prepare(b), "same lookback whatever the scale");
    bool scaled = true;
    for (int i = 14; i < 200; ++i) scaled = scaled && na.eval(a, i) * s == nb.eval(b, i);
    ok(scaled, "ATR of prices * 2^-40 = ATR * 2^-40, bit for bit");
}


// Linear closes 1..12 (close[i] = i + 1), period 3: every value has a closed form.
template <typename Node>
void checkLinear(const char *name, int lookback, double (*want)(double c)) {
    std::vector<double> linear;
    for (int k = 1; k <= 12; ++k) linear.push_back(k);
    const std::vector<st::Candle> candles = candlesFromCloses(linear);
    Node node(close(), 3);
    char what[128];
    std::snprintf(what, sizeof what, "%s(close,3): lookback %d", name, lookback);
    ok(node.prepare(candles) == lookback, what);
    std::snprintf(what, sizeof what, "%s(close,3): bar %d is NaN (warm-up)", name, lookback - 1);
    ok(std::isnan(node.eval(candles, lookback - 1)), what);
    bool match = true;
    for (int i = lookback; i < 12; ++i) {
        const double w = want(i + 1.0);
        match = match && std::fabs(node.eval(candles, i) - w) <= 1e-9 * std::fmax(1.0, std::fabs(w));
    }
    std::snprintf(what, sizeof what, "%s(close,3): every bar matches the closed form", name);
    ok(match, what);
}

void testPeriodFamily() {
    std::printf("\n[8] single-series, single-period family on closes 1..12, period 3\n");
    checkLinear<st::WmaNode>("WMA", 2, [](double c) { return c - 2.0 / 3.0; });           // (1,2,3)/6 weights
    checkLinear<st::DemaNode>("DEMA", 4, [](double c) { return c; });                     // 2·EMA − EMA(EMA) cancels the lag
    checkLinear<st::TemaNode>("TEMA", 6, [](double c) { return c; });                     // same, third order
    checkLinear<st::TrimaNode>("TRIMA", 2, [](double c) { return c - 1.0; });             // (1,2,1)/4 weights
    checkLinear<st::LinearregNode>("LINEARREG", 2, [](double c) { return c; });           // exact fit on a line
    checkLinear<st::StddevNode>("STDDEV", 2, [](double) { return std::sqrt(2.0 / 3.0); }); // population stddev of 3 steps
    checkLinear<st::MaxNode>("MAX", 2, [](double c) { return c; });
    checkLinear<st::MinNode>("MIN", 2, [](double c) { return c - 2.0; });
    checkLinear<st::SumNode>("SUM", 2, [](double c) { return 3.0 * c - 3.0; });
    checkLinear<st::MomNode>("MOM", 3, [](double) { return 3.0; });
    checkLinear<st::RocNode>("ROC", 3, [](double c) { return 300.0 / (c - 3.0); });
    checkLinear<st::RocpNode>("ROCP", 3, [](double c) { return 3.0 / (c - 3.0); });
    checkLinear<st::CmoNode>("CMO", 3, [](double) { return 100.0; });                     // gains only
    checkLinear<st::TrixNode>("TRIX", 7, [](double c) { return 100.0 / (c - 4.0); });     // 1-bar ROC of EMA³ (lag 3)

    // KAMA: efficiency ratio 1 on a line → sc = (2/3)², seeded on the previous close
    std::vector<double> linear;
    for (int k = 1; k <= 12; ++k) linear.push_back(k);
    const std::vector<st::Candle> candles = candlesFromCloses(linear);
    st::KamaNode kama(close(), 3);
    ok(kama.prepare(candles) == 3, "KAMA(close,3): lookback 3");
    ok(std::isnan(kama.eval(candles, 2)), "KAMA(close,3): bar 2 is NaN");
    near(kama.eval(candles, 3), 3.0 + 4.0 / 9.0, "KAMA(close,3): bar 3 = 3 + 4/9");

    // TA-Lib minimum periods are enforced by the ctor
    bool threw = false;
    try { st::LinearregNode bad(close(), 1); } catch (const std::invalid_argument &) { threw = true; }
    ok(threw, "LINEARREG period 1 → invalid_argument (TA-Lib minimum 2)");
    threw = false;
    try { st::MomNode nullSource(nullptr, 3); } catch (const std::invalid_argument &) { threw = true; }
    ok(threw, "null source → invalid_argument");
}

// Steady uptrend: close = i + 10, high = close + 1, low = close - 1 (every bar: +1, range 2).
template <typename Node>
void checkTrend(const char *name, int lookback, double (*want)(double c)) {
    std::vector<st::Candle> candles;
    std::time_t t = 1577836800;
    for (int k = 0; k < 20; ++k) {
        const double c = k + 10.0;
        candles.push_back(st::Candle{t, c, c + 1.0, c - 1.0, c, 1000.0});
        t += 86400;
    }
    Node node(3);
    char what[128];
    std::snprintf(what, sizeof what, "%s(3): lookback %d", name, lookback);
    ok(node.prepare(candles) == lookback, what);
    std::snprintf(what, sizeof what, "%s(3): bar %d is NaN (warm-up)", name, lookback - 1);
    ok(std::isnan(node.eval(candles, lookback - 1)), what);
    bool match = true;
    for (int i = lookback; i < 20; ++i) {
        const double w = want(i + 10.0);
        match = match && std::fabs(node.eval(candles, i) - w) <= 1e-9 * std::fmax(1.0, std::fabs(w));
    }
    std::snprintf(what, sizeof what, "%s(3): every bar matches the closed form", name);
    ok(match, what);
}

void testHlcFamily() {
    std::printf("\n[9] high/low/close family on a steady uptrend, period 3\n");
    checkTrend<st::NatrNode>("NATR", 3, [](double c) { return 200.0 / c; });  // TR = 2 every bar
    checkTrend<st::WillrNode>("WILLR", 2, [](double) { return -25.0; });      // HH = c+1, LL = c-3
    checkTrend<st::CciNode>("CCI", 2, [](double) { return 100.0; });          // (tp - sma) / (0.015 * 2/3)
    checkTrend<st::DxNode>("DX", 3, [](double) { return 100.0; });            // only +DM
    checkTrend<st::AdxNode>("ADX", 5, [](double) { return 100.0; });
    checkTrend<st::AdxrNode>("ADXR", 7, [](double) { return 100.0; });

    bool threw = false;
    try { st::AdxNode bad(1); } catch (const std::invalid_argument &) { threw = true; }
    ok(threw, "ADX period 1 → invalid_argument (TA-Lib minimum 2)");
}
} // namespace

int main() {
    testEmaHandValues();
    testSmaVsOracle();
    testEmaNode();
    testEmaScaleInvariance();
    testRsiHandValues();
    testRsiScaleInvariance();
    testAtrHandValues();
    testAtrScale();
    testPeriodFamily();
    testHlcFamily();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
