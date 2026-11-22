// ÉCHAFAUDAGE — Voie B step 4: indicator functions and their nodes.
//
// Each indicator is checked against values computed BY HAND on a few bars,
// plus its lookback and its invariance to the price scale.
// Build: make test-indicators

#include "core/common_types/types.hpp"
#include "indicators/sma/sma.hpp"
#include "rules/indicators/ema/ema_node.hpp"
#include "rules/indicators/rsi/rsi_node.hpp"
#include "rules/indicators/sma/sma_node.hpp"
#include "rules/values/field/field_node.hpp"

#include <cmath>
#include <cstdio>
#include <ctime>
#include <memory>
#include <stdexcept>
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
    std::printf("\n[1b] SmaNode (TA_SMA) vs st::sma oracle (outBegIdx trap)\n");
    std::vector<double> closes;
    for (int k = 0; k < 120; ++k) closes.push_back(50.0 + 10.0 * std::sin(k / 5.0) + 0.1 * k);
    const std::vector<st::Candle> candles = candlesFromCloses(closes);
    st::SmaNode node(close(), 14);
    ok(node.prepare(candles) == 13, "lookback of SMA(close,14) is 13");
    ok(std::isnan(node.eval(candles, 12)), "bar 12 is NaN");
    bool match = true;
    for (int i = 13; i < 120; ++i) match = match && std::fabs(node.eval(candles, i) - st::sma(closes, i, 14)) <= 1e-12 * closes[i];
    ok(match, "every bar equals st::sma: no index shift");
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

} // namespace

int main() {
    testEmaHandValues();
    testSmaVsOracle();
    testEmaNode();
    testEmaScaleInvariance();
    testRsiHandValues();
    testRsiScaleInvariance();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
