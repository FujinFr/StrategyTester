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
#include "indicators/aroon/aroon_node.hpp"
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
#include "indicators/stoch/stoch_node.hpp"
#include "indicators/stochrsi/stochrsi_node.hpp"
#include "rules/values/field/field_node.hpp"

#include <ta-lib/ta_libc.h>

#include <array>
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
// ---- wave 2: stoch, aroon, stochrsi -----------------------------------------------------------
// Helpers wavyCloses / checkNoLookAhead / throwsInvalid come from wave 1 (S10-1).

// Candles from explicit {high, low, close} rows (open = close, constant volume).
std::vector<st::Candle> candlesFromHlc(const std::vector<std::array<double, 3>> &rows) {
    std::vector<st::Candle> candles;
    std::time_t t = 1577836800;
    for (const auto &r : rows) {
        candles.push_back(st::Candle{t, r[2], r[0], r[1], r[2], 1000.0});
        t += 86400;
    }
    return candles;
}

// Candles from {high, low} rows only: the close is the midpoint (AROON ignores it).
std::vector<st::Candle> candlesFromHighLow(const std::vector<std::array<double, 2>> &rows) {
    std::vector<std::array<double, 3>> hlc;
    for (const auto &r : rows) hlc.push_back({r[0], r[1], (r[0] + r[1]) / 2.0});
    return candlesFromHlc(hlc);
}

// Trend + sine closes with a varying, always positive high/low spread (offsets in [0.5, 2.5]).
// `scale` multiplies every field: a power of two scales every value exactly.
std::vector<st::Candle> wavyHlcCandles(int n, double scale) {
    std::vector<st::Candle> candles;
    for (int k = 0; k < n; ++k) {
        const double c = scale * (100.0 + 0.2 * k + 8.0 * std::sin(k / 6.0));
        const double h = c + scale * (1.5 + std::sin(k / 2.5));
        const double l = c - scale * (1.5 + std::cos(k / 3.5));
        candles.push_back(st::Candle{1577836800L + k * 86400L, c, h, l, c, 1000.0});
    }
    return candles;
}

// Like checkNoLookAhead, but the future bars change high, low AND close (the node reads all three).
template <typename MakeNode>
void checkNoLookAheadHlc(const char *name, MakeNode make) {
    const std::vector<st::Candle> a = wavyHlcCandles(200, 1.0);
    std::vector<st::Candle> b = a;
    for (int k = 150; k < 200; ++k) {
        b[k].highest *= 3.0;
        b[k].lowest *= 3.0;
        b[k].closePrice *= 3.0;
    }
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

// ---- STOCH oracle: raw %K, then SMA(slowk) = %K, then SMA(slowd) of that = %D ----

// 100·(close − LL)/(HH − LL) over the `fastk` bars ending at i (0 on a flat window, as TA-Lib).
double naiveRawK(const std::vector<st::Candle> &c, int i, int fastk) {
    double hh = c[i].highest, ll = c[i].lowest;
    for (int k = i - fastk + 1; k <= i; ++k) {
        hh = std::fmax(hh, c[k].highest);
        ll = std::fmin(ll, c[k].lowest);
    }
    return hh == ll ? 0.0 : 100.0 * (c[i].closePrice - ll) / (hh - ll);
}

double naiveSlowK(const std::vector<st::Candle> &c, int i, int fastk, int slowk) {
    double total = 0.0;
    for (int k = i - slowk + 1; k <= i; ++k) total += naiveRawK(c, k, fastk);
    return total / slowk;
}

double naiveSlowD(const std::vector<st::Candle> &c, int i, int fastk, int slowk, int slowd) {
    double total = 0.0;
    for (int k = i - slowd + 1; k <= i; ++k) total += naiveSlowK(c, k, fastk, slowk);
    return total / slowd;
}

void testStoch() {
    std::printf("\n[12] StochNode (TA_STOCH, multi-output, high/low/close)\n");
    using st::StochNode;
    using st::StochOutput;

    // 12 bars {high, low, close}. fastk 3, slowk 2, slowd 2.
    // Raw %K = 100·(close − LL3)/(HH3 − LL3) over the last 3 bars:
    //  bar  H   L   C   HH3 LL3   raw %K
    //   2  11   6   7    11   6   100·1/5 = 20
    //   3  11   7  10    11   6   100·4/5 = 80
    //   4  10   6   6    11   6   0
    //   5  11   7  11    11   6   100
    //   6  10   6   9    11   6   60
    //   7  11   7   8    11   6   40
    //   8  10   6  10    11   6   80
    //   9  14   9  13    14   6   100·7/8 = 87.5   ← the new high enters the window
    //  10  13  10  10    14   6   100·4/8 = 50
    //  11  12  10  11    14   9   100·2/5 = 40     ← the old low (6, bar 8) leaves the window
    // %K = SMA2(raw): 4 → 40 · 5 → 50 · 6 → 80 · 7 → 50 · 8 → 60 · 9 → 83.75 · 10 → 68.75 · 11 → 45
    // %D = SMA2(%K) : 4 → 45 · 5 → 45 · 6 → 65 · 7 → 65 · 8 → 55 · 9 → 71.875 · 10 → 76.25 · 11 → 56.875
    // TA_STOCH aligns both outputs on the same first bar: lookback = 2 + 1 + 1 = 4.
    const std::vector<st::Candle> hand = candlesFromHlc({{10, 6, 8}, {11, 7, 11}, {11, 6, 7}, {11, 7, 10}, {10, 6, 6}, {11, 7, 11},
                                                         {10, 6, 9}, {11, 7, 8}, {10, 6, 10}, {14, 9, 13}, {13, 10, 10}, {12, 10, 11}});
    StochNode k(3, 2, 2, StochOutput::K), d(3, 2, 2, StochOutput::D);
    ok(k.prepare(hand) == 4 && d.prepare(hand) == 4, "STOCH(3,2,2): both outputs have lookback 4");
    ok(k.prepare(hand) == TA_STOCH_Lookback(3, 2, TA_MAType_SMA, 2, TA_MAType_SMA), "STOCH(3,2,2): lookback = TA_STOCH_Lookback");
    ok(std::isnan(k.eval(hand, 3)) && std::isnan(d.eval(hand, 3)), "STOCH: bar 3 is NaN (warm-up, K and D)");
    const double wantK[] = {40.0, 50.0, 80.0, 50.0, 60.0, 83.75, 68.75, 45.0};
    const double wantD[] = {45.0, 45.0, 65.0, 65.0, 55.0, 71.875, 76.25, 56.875};
    bool handK = true, handD = true;
    for (int i = 4; i < 12; ++i) {
        handK = handK && std::fabs(k.eval(hand, i) - wantK[i - 4]) < 1e-12;
        handD = handD && std::fabs(d.eval(hand, i) - wantD[i - 4]) < 1e-12;
    }
    ok(handK, "STOCH(3,2,2): %K matches the hand values on bars 4..11");
    ok(handD, "STOCH(3,2,2): %D matches the hand values on bars 4..11");

    // slowk = slowd = 1: no smoothing, %K = %D = the raw %K of the table above, from bar 2 (lookback 2)
    const double wantRaw[] = {20.0, 80.0, 0.0, 100.0, 60.0, 40.0, 80.0, 87.5, 50.0, 40.0};
    StochNode rawK(3, 1, 1, StochOutput::K), rawD(3, 1, 1, StochOutput::D);
    ok(rawK.prepare(hand) == 2 && rawD.prepare(hand) == 2, "STOCH(3,1,1): lookback 2");
    ok(std::isnan(rawK.eval(hand, 1)) && std::isnan(rawD.eval(hand, 1)), "STOCH(3,1,1): bar 1 is NaN (warm-up)");
    bool rawOk = true;
    for (int i = 2; i < 12; ++i) {
        rawOk = rawOk && std::fabs(rawK.eval(hand, i) - wantRaw[i - 2]) < 1e-12 && std::fabs(rawD.eval(hand, i) - wantRaw[i - 2]) < 1e-12;
    }
    ok(rawOk, "STOCH(3,1,1): %K = %D = raw %K (20 80 0 100 60 40 80 87.5 50 40) from bar 2");

    // flat window (high = low = close): HH - LL = 0, TA-Lib gives 0 (not NaN, not a crash) once warmed up
    const std::vector<st::Candle> flat = candlesFromHlc({{5, 5, 5}, {5, 5, 5}, {5, 5, 5}, {5, 5, 5}, {5, 5, 5}, {5, 5, 5}});
    StochNode fk(3, 2, 2, StochOutput::K), fd(3, 2, 2, StochOutput::D);
    ok(fk.prepare(flat) == 4 && fd.prepare(flat) == 4, "STOCH(3,2,2) on flat bars: lookback 4");
    ok(std::isnan(fk.eval(flat, 3)), "STOCH on flat bars: bar 3 is still NaN (warm-up)");
    ok(fk.eval(flat, 4) == 0.0 && fk.eval(flat, 5) == 0.0 && fd.eval(flat, 4) == 0.0 && fd.eval(flat, 5) == 0.0,
       "STOCH on flat bars: %K = %D = 0 from the end of the warm-up (not NaN)");

    // naive oracle on a wavy series, three DIFFERENT periods (a swapped slowk/slowd shows up)
    const std::vector<st::Candle> wavy = wavyHlcCandles(200, 1.0);
    StochNode wk(5, 3, 4, StochOutput::K), wd(5, 3, 4, StochOutput::D);
    ok(wk.prepare(wavy) == 4 + 2 + 3 && wd.prepare(wavy) == 9, "STOCH(5,3,4): lookback = 4 + 2 + 3 = 9");
    ok(std::isnan(wk.eval(wavy, 8)) && !std::isnan(wk.eval(wavy, 9)), "STOCH(5,3,4): defined exactly from bar 9");
    bool oracleK = true, oracleD = true, bounded = true;
    for (int i = 9; i < 200; ++i) {
        oracleK = oracleK && std::fabs(wk.eval(wavy, i) - naiveSlowK(wavy, i, 5, 3)) <= 1e-12;
        oracleD = oracleD && std::fabs(wd.eval(wavy, i) - naiveSlowD(wavy, i, 5, 3, 4)) <= 1e-12;
        bounded = bounded && wk.eval(wavy, i) >= 0.0 && wk.eval(wavy, i) <= 100.0;
    }
    ok(oracleK, "STOCH(5,3,4): %K = naive SMA3(raw %K) on every bar");
    ok(oracleD, "STOCH(5,3,4): %D = naive SMA4(%K) on every bar");
    ok(bounded, "STOCH: %K stays within [0, 100]");

    StochNode defaults(14, 3, 3, StochOutput::K);
    ok(defaults.prepare(wavy) == 13 + 2 + 2, "STOCH(14,3,3): lookback 17");

    // price scale: %K/%D are ratios, so prices * 2^-40 must give the very same bits
    const std::vector<st::Candle> tiny = wavyHlcCandles(200, std::ldexp(1.0, -40));
    for (StochOutput o : {StochOutput::K, StochOutput::D}) {
        StochNode a(5, 3, 4, o), b(5, 3, 4, o);
        (void)a.prepare(wavy);
        (void)b.prepare(tiny);
        bool same = true;
        for (int i = 9; i < 200; ++i) same = same && a.eval(wavy, i) == b.eval(tiny, i);
        ok(same, o == StochOutput::K ? "STOCH %K of prices * 2^-40 = %K of prices, bit for bit"
                                     : "STOCH %D of prices * 2^-40 = %D of prices, bit for bit");
    }

    checkNoLookAheadHlc("STOCH %K", [] { return std::make_unique<StochNode>(5, 3, 4, StochOutput::K); });
    checkNoLookAheadHlc("STOCH %D", [] { return std::make_unique<StochNode>(5, 3, 4, StochOutput::D); });

    ok(throwsInvalid([] { StochNode bad(0, 3, 3, StochOutput::K); }), "fastk 0 → invalid_argument");
    ok(throwsInvalid([] { StochNode bad(14, 0, 3, StochOutput::K); }), "slowk 0 → invalid_argument");
    ok(throwsInvalid([] { StochNode bad(14, 3, 0, StochOutput::D); }), "slowd 0 → invalid_argument");
    ok(throwsInvalid([] { StochNode bad(14, -3, 3, StochOutput::D); }), "negative slowk → invalid_argument");
    StochNode few(14, 3, 3, StochOutput::K);
    const std::vector<st::Candle> fewBars = candlesFromHlc({{2, 1, 1.5}, {3, 1, 2}, {3, 2, 3}});
    ok(few.prepare(fewBars) == 17 && std::isnan(few.eval(fewBars, 2)), "too few candles: lookback still 17, bar 2 is NaN, no crash");
}

// ---- AROON oracle: bars since the extreme over the `period`+1 bars ending at i ----

// A tie goes to the most recent bar (TA-Lib compares with >= for highs and <= for lows).
double naiveAroonUp(const std::vector<st::Candle> &c, int i, int period) {
    int idx = i - period;
    for (int k = i - period; k <= i; ++k) {
        if (c[k].highest >= c[idx].highest) idx = k;
    }
    return 100.0 * (period - (i - idx)) / period;
}

double naiveAroonDown(const std::vector<st::Candle> &c, int i, int period) {
    int idx = i - period;
    for (int k = i - period; k <= i; ++k) {
        if (c[k].lowest <= c[idx].lowest) idx = k;
    }
    return 100.0 * (period - (i - idx)) / period;
}

void testAroon() {
    std::printf("\n[13] AroonNode (TA_AROON, multi-output, high/low)\n");
    using st::AroonNode;
    using st::AroonOutput;

    // 12 bars {high, low}, period 4 → window = 5 bars. up = 25·(4 − bars since the highest high), same for down.
    //  bar  H   L | window   highest (bar)  up | lowest (bar)  down | osc = up − down
    //   4  12   8 | 0..4     13 (3)         75 | 4 (2)          50  |  25
    //   5   9   3 | 1..5     13 (3)         50 | 3 (5)         100  | -50
    //   6  10   6 | 2..6     13 (3)         25 | 3 (5)          75  | -50
    //   7  14   7 | 3..7     14 (7)        100 | 3 (5)          50  |  50
    //   8   8   5 | 4..8     14 (7)         75 | 3 (5)          25  |  50
    //   9   8   5 | 5..9     14 (7)         50 | 3 (5)           0  |  50   ← the low sits on the oldest bar
    //  10  11   2 | 6..10    14 (7)         25 | 2 (10)        100  | -75
    //  11   7   4 | 7..11    14 (7)          0 | 2 (10)         75  | -75   ← the high sits on the oldest bar
    // TA_AROON fills (down, up) in that order: up and down differ on almost every bar, so a swap is caught.
    const std::vector<st::Candle> hand = candlesFromHighLow({{10, 5}, {12, 6}, {11, 4}, {13, 7}, {12, 8}, {9, 3},
                                                             {10, 6}, {14, 7}, {8, 5}, {8, 5}, {11, 2}, {7, 4}});
    AroonNode up(4, AroonOutput::Up), down(4, AroonOutput::Down), osc(4, AroonOutput::Osc);
    ok(up.prepare(hand) == 4 && down.prepare(hand) == 4 && osc.prepare(hand) == 4, "AROON(4): the three outputs have lookback 4");
    ok(up.prepare(hand) == TA_AROON_Lookback(4) && osc.prepare(hand) == TA_AROONOSC_Lookback(4), "AROON(4): lookback = TA_AROON_Lookback = TA_AROONOSC_Lookback");
    ok(std::isnan(up.eval(hand, 3)) && std::isnan(down.eval(hand, 3)) && std::isnan(osc.eval(hand, 3)), "AROON(4): bar 3 is NaN (warm-up)");
    const double wantUp[] = {75, 50, 25, 100, 75, 50, 25, 0};
    const double wantDown[] = {50, 100, 75, 50, 25, 0, 100, 75};
    const double wantOsc[] = {25, -50, -50, 50, 50, 50, -75, -75};
    bool handUp = true, handDown = true, handOsc = true;
    for (int i = 4; i < 12; ++i) {
        handUp = handUp && std::fabs(up.eval(hand, i) - wantUp[i - 4]) < 1e-12;
        handDown = handDown && std::fabs(down.eval(hand, i) - wantDown[i - 4]) < 1e-12;
        handOsc = handOsc && std::fabs(osc.eval(hand, i) - wantOsc[i - 4]) < 1e-12;
    }
    ok(handUp, "AROON(4): up matches the hand values on bars 4..11");
    ok(handDown, "AROON(4): down matches the hand values on bars 4..11 (not swapped with up)");
    ok(handOsc, "AROON(4): osc = up - down matches the hand values on bars 4..11");

    // ties: highs 12,12 on bars 1,2 and lows 5,5 on bars 0,1 → the MOST RECENT bar wins (TA-Lib)
    const std::vector<st::Candle> ties = candlesFromHighLow({{10, 5}, {12, 5}, {12, 6}, {9, 6}, {8, 7}});
    AroonNode tu(4, AroonOutput::Up), td(4, AroonOutput::Down);
    (void)tu.prepare(ties);
    (void)td.prepare(ties);
    near(tu.eval(ties, 4), 50.0, "AROON ties: highest 12 on bars 1 and 2 → bar 2 wins → up = 25·(4-2) = 50");
    near(td.eval(ties, 4), 25.0, "AROON ties: lowest 5 on bars 0 and 1 → bar 1 wins → down = 25·(4-3) = 25");

    // naive oracle on a wavy series, plus osc against TA-Lib's own TA_AROONOSC
    const std::vector<st::Candle> wavy = wavyHlcCandles(200, 1.0);
    AroonNode wu(14, AroonOutput::Up), wd(14, AroonOutput::Down), wo(14, AroonOutput::Osc);
    ok(wu.prepare(wavy) == 14 && wd.prepare(wavy) == 14 && wo.prepare(wavy) == 14, "AROON(14): lookback 14");
    bool oracleUp = true, oracleDown = true, oscIdentity = true;
    for (int i = 14; i < 200; ++i) {
        oracleUp = oracleUp && std::fabs(wu.eval(wavy, i) - naiveAroonUp(wavy, i, 14)) <= 1e-12;
        oracleDown = oracleDown && std::fabs(wd.eval(wavy, i) - naiveAroonDown(wavy, i, 14)) <= 1e-12;
        oscIdentity = oscIdentity && std::fabs(wo.eval(wavy, i) - (wu.eval(wavy, i) - wd.eval(wavy, i))) <= 1e-12;
    }
    ok(oracleUp, "AROON(14): up = naive position of the highest high on every bar");
    ok(oracleDown, "AROON(14): down = naive position of the lowest low on every bar");
    ok(oscIdentity, "AROON(14): osc = up - down on every bar");

    std::vector<double> highs, lows, expectedOsc(wavy.size());
    for (const st::Candle &c : wavy) {
        highs.push_back(c.highest);
        lows.push_back(c.lowest);
    }
    int begIdx = 0, nbElement = 0;
    const TA_RetCode code = TA_AROONOSC(0, 199, highs.data(), lows.data(), 14, &begIdx, &nbElement, expectedOsc.data());
    ok(code == TA_SUCCESS && begIdx == 14 && nbElement == 186, "TA_AROONOSC(14) itself starts at bar 14");
    bool sameAsTalib = true;
    for (int k = 0; k < nbElement; ++k) sameAsTalib = sameAsTalib && std::fabs(wo.eval(wavy, begIdx + k) - expectedOsc[k]) <= 1e-12;
    ok(sameAsTalib, "AROON osc = TA_AROONOSC to 1e-12 on every bar");

    // price scale: positions of extremes do not depend on it, bit for bit
    const std::vector<st::Candle> tiny = wavyHlcCandles(200, std::ldexp(1.0, -40));
    for (AroonOutput o : {AroonOutput::Up, AroonOutput::Down, AroonOutput::Osc}) {
        AroonNode a(14, o), b(14, o);
        (void)a.prepare(wavy);
        (void)b.prepare(tiny);
        bool same = true;
        for (int i = 14; i < 200; ++i) same = same && a.eval(wavy, i) == b.eval(tiny, i);
        ok(same, "AROON of prices * 2^-40 = AROON of prices, bit for bit");
    }

    checkNoLookAheadHlc("AROON up", [] { return std::make_unique<AroonNode>(14, AroonOutput::Up); });
    checkNoLookAheadHlc("AROON down", [] { return std::make_unique<AroonNode>(14, AroonOutput::Down); });
    checkNoLookAheadHlc("AROON osc", [] { return std::make_unique<AroonNode>(14, AroonOutput::Osc); });

    ok(throwsInvalid([] { AroonNode bad(1, AroonOutput::Up); }), "period 1 → invalid_argument (TA-Lib minimum 2)");
    ok(throwsInvalid([] { AroonNode bad(0, AroonOutput::Osc); }), "period 0 → invalid_argument");
    ok(throwsInvalid([] { AroonNode bad(-5, AroonOutput::Down); }), "negative period → invalid_argument");
    AroonNode few(14, AroonOutput::Up);
    const std::vector<st::Candle> fewBars = candlesFromHighLow({{2, 1}, {3, 1}, {3, 2}});
    ok(few.prepare(fewBars) == 14 && std::isnan(few.eval(fewBars, 2)), "too few candles: lookback still 14, bar 2 is NaN, no crash");
}

// ---- STOCHRSI oracle: the stochastic formula (fast %K, then SMA fastd) applied to an RSI series ----

// rsi[k] is NaN during the RSI warm-up; the window must hold only defined values.
double naiveStochRsiK(const std::vector<double> &rsi, int i, int fastk) {
    double hh = rsi[i], ll = rsi[i];
    for (int k = i - fastk + 1; k <= i; ++k) {
        hh = std::fmax(hh, rsi[k]);
        ll = std::fmin(ll, rsi[k]);
    }
    return hh == ll ? 0.0 : 100.0 * (rsi[i] - ll) / (hh - ll);
}

double naiveStochRsiD(const std::vector<double> &rsi, int i, int fastk, int fastd) {
    double total = 0.0;
    for (int k = i - fastd + 1; k <= i; ++k) total += naiveStochRsiK(rsi, k, fastk);
    return total / fastd;
}

// RSI series of `source` over `candles`, as RsiNode computes it (NaN during warm-up).
std::vector<double> rsiSeries(std::unique_ptr<st::ValueNode> source, int period, const std::vector<st::Candle> &candles) {
    st::RsiNode rsi(std::move(source), period);
    (void)rsi.prepare(candles);
    std::vector<double> series;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) series.push_back(rsi.eval(candles, i));
    return series;
}

void testStochRsi() {
    std::printf("\n[14] StochRsiNode (TA_STOCHRSI, multi-output, one series)\n");
    using st::StochOutput;
    using st::StochRsiNode;

    // closes 1,2,3,2,3,4,3,2,4 · RSI(2) = [_, _, 100, 50, 75, 87.5, 43.75, 21.875, 73.958…]
    //   (bar 6: gain .4375, loss .5625 → 43.75 · bar 7: gain .21875, loss .78125 → 21.875 · bar 8: +2 → gain 1.109375, loss .390625)
    // fastk 3 → raw %K = 100·(rsi − min3)/(max3 − min3):
    //   bar 4: window 100,50,75 → 50 · bar 5: 50,75,87.5 → 100 · bar 6: 75,87.5,43.75 → 0
    //   bar 7: 87.5,43.75,21.875 → 0 · bar 8: 43.75,21.875,73.96 → 100
    // fastd 2 → %D = SMA2(%K): bar 5 → (50+100)/2 = 75 · bar 6 → 50 · bar 7 → 0 · bar 8 → 50
    // TA_STOCHRSI aligns both outputs on the first %D bar: lookback = 2 (rsi) + 2 (fastk-1) + 1 (fastd-1) = 5.
    const std::vector<st::Candle> hand = candlesFromCloses({1, 2, 3, 2, 3, 4, 3, 2, 4});
    StochRsiNode k(close(), 2, 3, 2, StochOutput::K), d(close(), 2, 3, 2, StochOutput::D);
    ok(k.prepare(hand) == 5 && d.prepare(hand) == 5, "STOCHRSI(2,3,2): both outputs have lookback 5");
    ok(k.prepare(hand) == TA_STOCHRSI_Lookback(2, 3, 2, TA_MAType_SMA), "STOCHRSI(2,3,2): lookback = TA_STOCHRSI_Lookback");
    ok(std::isnan(k.eval(hand, 4)) && std::isnan(d.eval(hand, 4)), "STOCHRSI: bar 4 is NaN (warm-up, K and D)");
    const double wantK[] = {100.0, 0.0, 0.0, 100.0};
    const double wantD[] = {75.0, 50.0, 0.0, 50.0};
    bool handK = true, handD = true;
    for (int i = 5; i < 9; ++i) {
        handK = handK && std::fabs(k.eval(hand, i) - wantK[i - 5]) < 1e-9;
        handD = handD && std::fabs(d.eval(hand, i) - wantD[i - 5]) < 1e-9;
    }
    ok(handK, "STOCHRSI(2,3,2): %K matches the hand values on bars 5..8");
    ok(handD, "STOCHRSI(2,3,2): %D matches the hand values on bars 5..8");

    // flat RSI window: closes 1..10 only rise, RSI = 100 on every bar, so max = min and TA-Lib gives 0 (not NaN)
    std::vector<double> rising;
    for (int c = 1; c <= 10; ++c) rising.push_back(c);
    const std::vector<st::Candle> rise = candlesFromCloses(rising);
    StochRsiNode rk(close(), 2, 3, 2, StochOutput::K), rd(close(), 2, 3, 2, StochOutput::D);
    ok(rk.prepare(rise) == 5 && rd.prepare(rise) == 5, "STOCHRSI(2,3,2) on rising closes: lookback 5");
    bool flatZero = std::isnan(rk.eval(rise, 4)) && std::isnan(rd.eval(rise, 4));
    for (int i = 5; i < 10; ++i) flatZero = flatZero && rk.eval(rise, i) == 0.0 && rd.eval(rise, i) == 0.0;
    ok(flatZero, "STOCHRSI on a flat RSI: NaN up to bar 4, then %K = %D = 0 on bars 5..9");

    // = the stochastic formula on the RSI series computed here (RsiNode), distinct periods 14 / 5 / 3
    const std::vector<st::Candle> wavy = candlesFromCloses(wavyCloses(200, 1.0));
    const std::vector<double> rsi = rsiSeries(close(), 14, wavy);
    StochRsiNode wk(close(), 14, 5, 3, StochOutput::K), wd(close(), 14, 5, 3, StochOutput::D);
    ok(wk.prepare(wavy) == 14 + 4 + 2 && wd.prepare(wavy) == 20, "STOCHRSI(14,5,3): lookback = 14 + 4 + 2 = 20");
    ok(std::isnan(wk.eval(wavy, 19)) && !std::isnan(wk.eval(wavy, 20)), "STOCHRSI(14,5,3): defined exactly from bar 20");
    bool formulaK = true, formulaD = true, bounded = true;
    for (int i = 20; i < 200; ++i) {
        formulaK = formulaK && std::fabs(wk.eval(wavy, i) - naiveStochRsiK(rsi, i, 5)) <= 1e-9;
        formulaD = formulaD && std::fabs(wd.eval(wavy, i) - naiveStochRsiD(rsi, i, 5, 3)) <= 1e-9;
        bounded = bounded && wk.eval(wavy, i) >= 0.0 && wk.eval(wavy, i) <= 100.0;
    }
    ok(formulaK, "STOCHRSI(14,5,3): %K = stochastic formula on RsiNode(14) on every bar");
    ok(formulaD, "STOCHRSI(14,5,3): %D = SMA3 of %K on every bar");
    ok(bounded, "STOCHRSI: %K stays within [0, 100]");

    // source in series: STOCHRSI(SMA(close,3)) reads the RSI of the smoothed series, lookback = 2 + 20
    const std::vector<double> smoothedRsi = rsiSeries(std::make_unique<st::SmaNode>(close(), 3), 14, wavy);
    StochRsiNode nested(std::make_unique<st::SmaNode>(close(), 3), 14, 5, 3, StochOutput::K);
    ok(nested.prepare(wavy) == 2 + 20, "STOCHRSI(SMA(close,3)) lookback is a SUM: 2 + 20");
    ok(std::isnan(nested.eval(wavy, 21)) && !std::isnan(nested.eval(wavy, 22)), "nested: defined exactly from bar 22");
    bool nestedOk = true;
    for (int i = 22; i < 200; ++i) nestedOk = nestedOk && std::fabs(nested.eval(wavy, i) - naiveStochRsiK(smoothedRsi, i, 5)) <= 1e-9;
    ok(nestedOk, "nested: %K = stochastic formula on RSI(SMA(close,3))");

    // price scale: prices * 2^-40 are an exact scaling, RSI sees the same gains/losses ratios, so the bits are the same
    const std::vector<st::Candle> tiny = candlesFromCloses(wavyCloses(200, std::ldexp(1.0, -40)));
    StochRsiNode ta(close(), 14, 5, 3, StochOutput::K), tb(close(), 14, 5, 3, StochOutput::K);
    ok(ta.prepare(wavy) == tb.prepare(tiny), "same lookback whatever the scale");
    double worst = 0.0;
    for (int i = 20; i < 200; ++i) worst = std::fmax(worst, std::fabs(ta.eval(wavy, i) - tb.eval(tiny, i)));
    std::printf("  worst |STOCHRSI(normal) - STOCHRSI(prices * 2^-40)| = %g\n", worst);
    ok(worst == 0.0, "STOCHRSI of prices * 2^-40 = STOCHRSI of prices, bit for bit");

    checkNoLookAhead("STOCHRSI %K", [] { return std::make_unique<StochRsiNode>(close(), 14, 5, 3, StochOutput::K); });
    checkNoLookAhead("STOCHRSI %D", [] { return std::make_unique<StochRsiNode>(close(), 14, 5, 3, StochOutput::D); });

    ok(throwsInvalid([] { StochRsiNode bad(close(), 1, 5, 3, StochOutput::K); }), "period 1 → invalid_argument (the RSI needs >= 2)");
    ok(throwsInvalid([] { StochRsiNode bad(close(), 0, 5, 3, StochOutput::K); }), "period 0 → invalid_argument");
    ok(throwsInvalid([] { StochRsiNode bad(close(), 14, 0, 3, StochOutput::K); }), "fastk 0 → invalid_argument");
    ok(throwsInvalid([] { StochRsiNode bad(close(), 14, 5, 0, StochOutput::D); }), "fastd 0 → invalid_argument");
    ok(throwsInvalid([] { StochRsiNode bad(nullptr, 14, 5, 3, StochOutput::K); }), "null source → invalid_argument");
    StochRsiNode few(close(), 14, 5, 3, StochOutput::K);
    const std::vector<st::Candle> fewBars = candlesFromCloses({1, 2, 3});
    ok(few.prepare(fewBars) == 20 && std::isnan(few.eval(fewBars, 2)), "too few candles: lookback still 20, bar 2 is NaN, no crash");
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
    testStoch();
    testAroon();
    testStochRsi();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
