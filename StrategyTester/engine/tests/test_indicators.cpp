// ÉCHAFAUDAGE — Voie B step 4: indicator nodes (SMA, EMA, RSI, ATR via TA-Lib).
//
// Each indicator is checked against values computed BY HAND on a few bars,
// plus its lookback and its invariance to the price scale.
// Build: make test-indicators

#include "core/common_types/types.hpp"
#include "indicators/atr/atr_node.hpp"
#include "indicators/bbands/bbands_node.hpp"
#include "indicators/macd/macd_node.hpp"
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
#include <limits>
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
// Sine + trend closes: no closed form, used for identities, oracles and invariances.
std::vector<double> wavyCloses(int n, double scale) {
    std::vector<double> closes;
    for (int k = 0; k < n; ++k) closes.push_back(scale * (100.0 + 0.2 * k + 8.0 * std::sin(k / 6.0)));
    return closes;
}

// Altering the future must leave every past value unchanged (anti-look-ahead).
template <typename MakeNode>
void checkNoLookAhead(const char *name, MakeNode make) {
    std::vector<double> closes = wavyCloses(200, 1.0);
    const std::vector<st::Candle> a = candlesFromCloses(closes);
    for (int k = 150; k < 200; ++k) closes[k] *= 3.0;
    const std::vector<st::Candle> b = candlesFromCloses(closes);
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

template <typename Fn>
bool throwsInvalid(Fn fn) {
    try { fn(); } catch (const std::invalid_argument &) { return true; }
    return false;
}

using SourceMaker = std::unique_ptr<st::ValueNode> (*)();

std::unique_ptr<st::ValueNode> sma2() { return std::make_unique<st::SmaNode>(close(), 2); }
std::unique_ptr<st::ValueNode> sma3() { return std::make_unique<st::SmaNode>(close(), 3); }

// The three outputs of one MACD configuration. prepare() prepares each one in its own statement (no short-circuit)
// and returns their common lookback, or -1 when they disagree, so a failure is a clean [FAIL], never an eval on a cold cache.
struct MacdTrio {
    st::MacdNode macd, signal, hist;
    MacdTrio(SourceMaker source, int fast, int slow, int sig)
        : macd(source(), fast, slow, sig, st::MacdOutput::Macd), signal(source(), fast, slow, sig, st::MacdOutput::Signal),
          hist(source(), fast, slow, sig, st::MacdOutput::Hist) {}
    int prepare(const std::vector<st::Candle> &candles) {
        const int a = macd.prepare(candles);
        const int b = signal.prepare(candles);
        const int c = hist.prepare(candles);
        return a == b && b == c ? a : -1;
    }
};

struct BbandsTrio {
    st::BbandsNode upper, middle, lower;
    BbandsTrio(SourceMaker source, int period, double up, double down)
        : upper(source(), period, up, down, st::BbandsOutput::Upper), middle(source(), period, up, down, st::BbandsOutput::Middle),
          lower(source(), period, up, down, st::BbandsOutput::Lower) {}
    int prepare(const std::vector<st::Candle> &candles) {
        const int a = upper.prepare(candles);
        const int b = middle.prepare(candles);
        const int c = lower.prepare(candles);
        return a == b && b == c ? a : -1;
    }
};

// False on NaN, unlike fmax-style accumulation.
bool within(double got, double want, double tolerance) { return std::fabs(got - want) <= tolerance; }

// Naive MACD, written from TA-Lib's definition: the slow EMA is seeded with the mean of bars [0, slow-1], the fast EMA with the
// mean of its own last `fast` bars ending at bar slow-1, both then run with k = 2/(p+1); the signal line is seeded with the mean
// of the first `signal` MACD values. NaN before the first defined bar of each series.
struct MacdSeries {
    std::vector<double> macd, signal, hist;
};

MacdSeries naiveMacd(const std::vector<double> &c, int fast, int slow, int sig) {
    const double nan = std::numeric_limits<double>::quiet_NaN();
    const int n = static_cast<int>(c.size());
    MacdSeries out{std::vector<double>(n, nan), std::vector<double>(n, nan), std::vector<double>(n, nan)};

    double emaSlow = 0.0, emaFast = 0.0;
    for (int k = 0; k < slow; ++k) emaSlow += c[k];
    emaSlow /= slow;
    for (int k = slow - fast; k < slow; ++k) emaFast += c[k];
    emaFast /= fast;
    std::vector<double> line(n, nan);
    line[slow - 1] = emaFast - emaSlow;
    for (int i = slow; i < n; ++i) {
        emaSlow += 2.0 / (slow + 1) * (c[i] - emaSlow);
        emaFast += 2.0 / (fast + 1) * (c[i] - emaFast);
        line[i] = emaFast - emaSlow;
    }

    const int first = slow - 1, start = first + sig - 1;
    double signal = 0.0;
    for (int k = 0; k < sig; ++k) signal += line[first + k];
    signal /= sig;
    for (int i = start; i < n; ++i) {
        if (i > start) signal += 2.0 / (sig + 1) * (line[i] - signal);
        out.macd[i] = line[i];
        out.signal[i] = signal;
        out.hist[i] = line[i] - signal;
    }
    return out;
}

void checkMacdOracle(int fast, int slow, int sig) {
    const std::vector<double> closes = wavyCloses(200, 1.0);
    const std::vector<st::Candle> candles = candlesFromCloses(closes);
    const MacdSeries want = naiveMacd(closes, fast, slow, sig);
    MacdTrio got(close, fast, slow, sig);
    const int lookback = got.prepare(candles);
    char what[128];
    std::snprintf(what, sizeof what, "MACD(%d,%d,%d): lookback = slow-1 + signal-1 = %d", fast, slow, sig, slow - 1 + sig - 1);
    ok(lookback == slow - 1 + sig - 1, what);
    bool match = true;
    for (int i = 0; i < 200; ++i) {
        if (i < lookback) {
            match = match && std::isnan(got.macd.eval(candles, i)) && std::isnan(got.signal.eval(candles, i)) &&
                    std::isnan(got.hist.eval(candles, i));
        } else {
            match = match && within(got.macd.eval(candles, i), want.macd[i], 1e-9) &&
                    within(got.signal.eval(candles, i), want.signal[i], 1e-9) &&
                    within(got.hist.eval(candles, i), want.hist[i], 1e-9);
        }
    }
    std::snprintf(what, sizeof what, "MACD(%d,%d,%d) = naive EMA/SMA-seeded oracle on every bar (NaN before the lookback)", fast, slow, sig);
    ok(match, what);
}

// Multiplying every price by a power of two multiplies a price-unit indicator by the same power, bit for bit
// (2^-40 stresses tiny prices, 2^10 large ones). NaN never compares equal, so it fails.
template <typename MakeNode>
void checkPow2Scale(const char *name, MakeNode make) {
    const std::vector<st::Candle> base = candlesFromCloses(wavyCloses(200, 1.0));
    for (int exponent : {-40, 10}) {
        const double k = std::ldexp(1.0, exponent);
        const std::vector<st::Candle> scaled = candlesFromCloses(wavyCloses(200, k));
        auto a = make(), b = make();
        const int lookback = a->prepare(base);
        (void)b->prepare(scaled);
        bool same = lookback >= 0;
        for (int i = lookback; i < 200; ++i) same = same && a->eval(base, i) * k == b->eval(scaled, i);
        char what[128];
        std::snprintf(what, sizeof what, "%s: prices * 2^%d = output * 2^%d, bit for bit", name, exponent, exponent);
        ok(same, what);
    }
}

// Same series as `closes`, smoothed by a plain mean of `window` bars: element j = mean(closes[j .. j+window-1]).
// Feeding it to a node with a `close` source must equal feeding `closes` to the node with an SMA(window) source,
// shifted by window-1 bars.
std::vector<double> smoothed(const std::vector<double> &closes, int window) {
    std::vector<double> out;
    for (size_t j = 0; j + static_cast<size_t>(window) <= closes.size(); ++j) out.push_back(naiveSma(closes, static_cast<int>(j) + window - 1, window));
    return out;
}

void testMacd() {
    std::printf("\n[10] MacdNode (TA_MACD, multi-output)\n");
    using st::MacdNode;
    using st::MacdOutput;

    // constant series: every EMA equals the price → all three outputs are exactly 0
    const std::vector<st::Candle> flat = candlesFromCloses(std::vector<double>(80, 100.0));
    for (MacdOutput o : {MacdOutput::Macd, MacdOutput::Signal, MacdOutput::Hist}) {
        MacdNode node(close(), 12, 26, 9, o);
        ok(node.prepare(flat) == 25 + 8, "MACD(12,26,9): lookback = slow-1 + signal-1 = 33");
        ok(std::isnan(node.eval(flat, 32)), "MACD: bar 32 is NaN (warm-up)");
        bool zero = true;
        for (int i = 33; i < 80; ++i) zero = zero && node.eval(flat, i) == 0.0;
        ok(zero, "MACD on a constant series: output is 0 on every bar");
    }

    // linear closes: EMA(p) lags by (p-1)/2 → macd = (slow-fast)/2, signal = same, hist = 0
    std::vector<double> linear;
    for (int k = 1; k <= 80; ++k) linear.push_back(k);
    const std::vector<st::Candle> lc = candlesFromCloses(linear);
    MacdTrio lin(close, 12, 26, 9);
    ok(lin.prepare(lc) == 33, "linear closes: the three outputs share lookback 33");
    bool closed = true;
    for (int i = 33; i < 80; ++i) {
        closed = closed && within(lin.macd.eval(lc, i), 7.0, 1e-9) && within(lin.signal.eval(lc, i), 7.0, 1e-9) &&
                 within(lin.hist.eval(lc, i), 0.0, 1e-9);
    }
    ok(closed, "linear closes, MACD(12,26,9): macd = signal = 7, hist = 0");

    // independent oracle on a non-trivial series: pins which buffer is which, the seeds and the parameter order
    checkMacdOracle(12, 26, 9);
    checkMacdOracle(5, 13, 4);
    checkMacdOracle(3, 8, 1); // signal 1: TA-Lib's special branch, the signal line is the MACD line itself

    // hist = macd - signal on a non-trivial series
    const std::vector<st::Candle> wavy = candlesFromCloses(wavyCloses(200, 1.0));
    MacdTrio trio(close, 5, 13, 4);
    ok(trio.prepare(wavy) == 12 + 3, "MACD(5,13,4): the three outputs share lookback 15");
    bool identity = true;
    for (int i = 15; i < 200; ++i) {
        identity = identity && within(trio.hist.eval(wavy, i), trio.macd.eval(wavy, i) - trio.signal.eval(wavy, i), 1e-12);
    }
    ok(identity, "hist = macd - signal on every bar");

    // signal period 1: the signal line IS the MACD line, so hist is exactly 0
    MacdTrio one(close, 12, 26, 1);
    ok(one.prepare(wavy) == 25, "MACD(12,26,1): lookback 25");
    bool degenerate = true;
    for (int i = 25; i < 200; ++i) degenerate = degenerate && one.signal.eval(wavy, i) == one.macd.eval(wavy, i) && one.hist.eval(wavy, i) == 0.0;
    ok(degenerate, "MACD with signal_period 1: signal == macd and hist == 0 exactly");

    // source in series: MACD(SMA(close,2)) lookback = 1 + 15, and its VALUES are MACD of the smoothed series shifted by 1 bar
    const std::vector<double> wavyClosesSeries = wavyCloses(200, 1.0);
    MacdNode nested(sma2(), 5, 13, 4, MacdOutput::Signal);
    ok(nested.prepare(wavy) == 16, "MACD(SMA(close,2)) lookback is a SUM: 1 + 15");
    const std::vector<st::Candle> smooth2 = candlesFromCloses(smoothed(wavyClosesSeries, 2));
    MacdNode plain(close(), 5, 13, 4, MacdOutput::Signal);
    (void)plain.prepare(smooth2);
    bool shifted = std::isnan(nested.eval(wavy, 15));
    for (int i = 16; i < 200; ++i) shifted = shifted && within(nested.eval(wavy, i), plain.eval(smooth2, i - 1), 1e-9);
    ok(shifted, "MACD(SMA(close,2)) = MACD(close) of the smoothed series, one bar later (offset = source lookback)");

    // price scale: MACD is in price units, it scales WITH the price
    checkPow2Scale("MACD signal", [] { return std::make_unique<MacdNode>(close(), 5, 13, 4, MacdOutput::Signal); });
    checkPow2Scale("MACD hist", [] { return std::make_unique<MacdNode>(close(), 5, 13, 4, MacdOutput::Hist); });

    checkNoLookAhead("MACD", [] { return std::make_unique<MacdNode>(close(), 5, 13, 4, MacdOutput::Signal); });
    checkNoLookAhead("MACD(SMA(close,2))", [] { return std::make_unique<MacdNode>(sma2(), 5, 13, 4, MacdOutput::Signal); });

    ok(throwsInvalid([] { MacdNode bad(close(), 26, 12, 9, MacdOutput::Macd); }),
       "fast > slow → invalid_argument (TA-Lib would swap them silently)");
    ok(throwsInvalid([] { MacdNode bad(close(), 12, 12, 9, MacdOutput::Macd); }), "fast == slow → invalid_argument");
    ok(throwsInvalid([] { MacdNode bad(close(), 1, 26, 9, MacdOutput::Macd); }), "fast 1 → invalid_argument (TA-Lib minimum 2)");
    ok(throwsInvalid([] { MacdNode bad(close(), 12, 26, 0, MacdOutput::Macd); }), "signal 0 → invalid_argument");
    ok(throwsInvalid([] { MacdNode bad(nullptr, 12, 26, 9, MacdOutput::Macd); }), "null source → invalid_argument");

    // boundaries: exactly `lookback` bars give no output, `lookback + 1` gives exactly one, on the last bar
    const std::vector<double> c = wavyCloses(200, 1.0);
    const std::vector<st::Candle> k33 = candlesFromCloses(std::vector<double>(c.begin(), c.begin() + 33));
    const std::vector<st::Candle> k34 = candlesFromCloses(std::vector<double>(c.begin(), c.begin() + 34));
    MacdNode atLookback(close(), 12, 26, 9, MacdOutput::Macd), oneMore(close(), 12, 26, 9, MacdOutput::Macd);
    ok(atLookback.prepare(k33) == 33, "MACD on 3 bars: lookback still 33, no crash");
    bool allNan = true;
    for (int i = 0; i < 33; ++i) allNan = allNan && std::isnan(atLookback.eval(k33, i));
    ok(allNan, "MACD with exactly `lookback` bars: no output, every bar NaN");
    ok(oneMore.prepare(k34) == 33, "MACD with lookback + 1 bars: lookback 33");
    ok(std::isnan(oneMore.eval(k34, 32)) && std::isfinite(oneMore.eval(k34, 33)), "MACD with lookback + 1 bars: one output, on the last bar");
    MacdNode few(close(), 12, 26, 9, MacdOutput::Macd);
    ok(few.prepare(candlesFromCloses({1, 2, 3})) == 33 && std::isnan(few.eval(candlesFromCloses({1, 2, 3}), 2)),
       "too few candles: lookback still 33, every bar NaN, no crash");
}

// Population standard deviation of the `period` values ending at i (TA-Lib's BBANDS uses it).
double naiveStddev(const std::vector<double> &v, int i, int period) {
    const double mean = naiveSma(v, i, period);
    double sq = 0.0;
    for (int k = i - period + 1; k <= i; ++k) sq += (v[k] - mean) * (v[k] - mean);
    return std::sqrt(sq / period);
}

void testBbands() {
    std::printf("\n[11] BbandsNode (TA_BBANDS, multi-output)\n");
    using st::BbandsNode;
    using st::BbandsOutput;

    // linear closes 1..12, period 3: middle = c - 1, sigma = sqrt(2/3); asymmetric widths 2 (up) / 1 (down)
    std::vector<double> linear;
    for (int k = 1; k <= 12; ++k) linear.push_back(k);
    const std::vector<st::Candle> lc = candlesFromCloses(linear);
    const double sigma = std::sqrt(2.0 / 3.0);
    BbandsTrio lin(close, 3, 2.0, 1.0);
    ok(lin.prepare(lc) == 2, "BBANDS(3): lookback period-1 = 2");
    ok(std::isnan(lin.upper.eval(lc, 1)), "BBANDS(3): bar 1 is NaN (warm-up)");
    bool closed = true;
    for (int i = 2; i < 12; ++i) {
        const double c = i + 1.0;
        closed = closed && within(lin.middle.eval(lc, i), c - 1.0, 1e-9) && within(lin.upper.eval(lc, i), c - 1.0 + 2.0 * sigma, 1e-9) &&
                 within(lin.lower.eval(lc, i), c - 1.0 - sigma, 1e-9);
    }
    ok(closed, "linear closes: middle = c-1, upper = middle + 2·sigma, lower = middle - 1·sigma");

    // naive oracle on a non-trivial series
    const std::vector<double> closes = wavyCloses(200, 1.0);
    const std::vector<st::Candle> wavy = candlesFromCloses(closes);
    BbandsTrio oracleNodes(close, 20, 2.0, 2.0);
    ok(oracleNodes.prepare(wavy) == 19, "BBANDS(20): the three outputs share lookback 19");
    bool oracle = true;
    for (int i = 19; i < 200; ++i) {
        const double sma = naiveSma(closes, i, 20), sd = naiveStddev(closes, i, 20);
        oracle = oracle && within(oracleNodes.middle.eval(wavy, i), sma, 1e-9) && within(oracleNodes.upper.eval(wavy, i), sma + 2 * sd, 1e-9) &&
                 within(oracleNodes.lower.eval(wavy, i), sma - 2 * sd, 1e-9);
    }
    ok(oracle, "BBANDS(20,2,2) = naive SMA ± 2 · population stddev on every bar");

    // source in series: BBANDS(SMA(close,3), 20) lookback is a SUM, and its VALUES are BBANDS of the smoothed series, 2 bars later
    BbandsTrio nested(sma3, 20, 2.0, 2.0);
    ok(nested.prepare(wavy) == 2 + 19, "BBANDS(SMA(close,3),20) lookback is a SUM: 2 + 19");
    const std::vector<st::Candle> smooth3 = candlesFromCloses(smoothed(closes, 3));
    BbandsTrio plain(close, 20, 2.0, 2.0);
    (void)plain.prepare(smooth3);
    bool shifted = std::isnan(nested.lower.eval(wavy, 20));
    for (int i = 21; i < 200; ++i) {
        shifted = shifted && within(nested.upper.eval(wavy, i), plain.upper.eval(smooth3, i - 2), 1e-9) &&
                  within(nested.middle.eval(wavy, i), plain.middle.eval(smooth3, i - 2), 1e-9) &&
                  within(nested.lower.eval(wavy, i), plain.lower.eval(smooth3, i - 2), 1e-9);
    }
    ok(shifted, "BBANDS(SMA(close,3)) = BBANDS(close) of the smoothed series, 2 bars later (offset = source lookback)");

    checkPow2Scale("BBANDS upper", [] { return std::make_unique<BbandsNode>(close(), 20, 2.0, 2.0, BbandsOutput::Upper); });
    checkPow2Scale("BBANDS lower", [] { return std::make_unique<BbandsNode>(close(), 20, 2.0, 2.0, BbandsOutput::Lower); });

    checkNoLookAhead("BBANDS", [] { return std::make_unique<BbandsNode>(close(), 20, 2.0, 2.0, BbandsOutput::Upper); });
    checkNoLookAhead("BBANDS(SMA(close,3))", [] { return std::make_unique<BbandsNode>(sma3(), 20, 2.0, 2.0, BbandsOutput::Lower); });

    const double nan = std::numeric_limits<double>::quiet_NaN();
    ok(throwsInvalid([] { BbandsNode bad(close(), 1, 2.0, 2.0, BbandsOutput::Middle); }), "period 1 → invalid_argument (TA-Lib minimum 2)");
    ok(throwsInvalid([] { BbandsNode bad(close(), 20, 0.0, 2.0, BbandsOutput::Upper); }), "stddev_up 0 → invalid_argument");
    ok(throwsInvalid([] { BbandsNode bad(close(), 20, 2.0, -1.0, BbandsOutput::Lower); }), "stddev_down < 0 → invalid_argument");
    ok(throwsInvalid([] { BbandsNode bad(close(), 20, 1001.0, 2.0, BbandsOutput::Upper); }), "stddev_up > 1000 → invalid_argument");
    ok(throwsInvalid([nan] { BbandsNode bad(close(), 20, nan, 2.0, BbandsOutput::Upper); }), "stddev_up NaN → invalid_argument");
    ok(throwsInvalid([] { BbandsNode bad(nullptr, 20, 2.0, 2.0, BbandsOutput::Upper); }), "null source → invalid_argument");
    ok(!throwsInvalid([] { BbandsNode edge(close(), 20, 1000.0, 1000.0, BbandsOutput::Upper); }), "stddev 1000 (inclusive bound) is accepted");
    ok(!throwsInvalid([] { BbandsNode edge(close(), 2, 1e-9, 1e-9, BbandsOutput::Lower); }), "period 2 and a tiny positive stddev are accepted");

    // boundaries: exactly `lookback` bars give no output, `lookback + 1` gives exactly one, on the last bar
    const std::vector<st::Candle> k19 = candlesFromCloses(std::vector<double>(closes.begin(), closes.begin() + 19));
    const std::vector<st::Candle> k20 = candlesFromCloses(std::vector<double>(closes.begin(), closes.begin() + 20));
    BbandsNode atLookback(close(), 20, 2.0, 2.0, BbandsOutput::Middle), oneMore(close(), 20, 2.0, 2.0, BbandsOutput::Middle);
    ok(atLookback.prepare(k19) == 19, "BBANDS on 19 bars: lookback still 19, no crash");
    bool allNan = true;
    for (int i = 0; i < 19; ++i) allNan = allNan && std::isnan(atLookback.eval(k19, i));
    ok(allNan, "BBANDS with exactly `lookback` bars: no output, every bar NaN");
    ok(oneMore.prepare(k20) == 19, "BBANDS with lookback + 1 bars: lookback 19");
    ok(std::isnan(oneMore.eval(k20, 18)) && std::isfinite(oneMore.eval(k20, 19)), "BBANDS with lookback + 1 bars: one output, on the last bar");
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
    testMacd();
    testBbands();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
