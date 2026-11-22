// ÉCHAFAUDAGE — Voie B étape ③ : the equivalence lock.
//
// Proves the AST interpreter is right BEFORE any parser line is written, by
// replaying the Voie A oracle (SmaCrossover) as a Voie B tree:
//
//   SmaCrossover(fast, slow)            RuleStrategy
//   ───────────────────────             ──────────────────────────────────
//   smaFast > smaSlow  → Long           long  = Compare(SMA(close,fast) >  SMA(close,slow))
//   smaFast < smaSlow  → Short          short = Compare(SMA(close,fast) <  SMA(close,slow))
//   equal / warm-up    → Flat           both false / i < lookback → Flat
//
// Note: SmaCrossover is a STATE strategy (fast above slow), not a cross EVENT,
// so the mirror tree uses CompareNode, not CrossNode.
//
// Oracle chain: naiveSma → SmaNode · SmaCrossover → AST.
// Build: make test-equivalence

#include "core/backtest.hpp"
#include "core/common_types/types.hpp"
#include "rules/conditions/compare/compare_node.hpp"
#include "indicators/sma/sma_node.hpp"
#include "rules/rule_strategy.hpp"
#include "rules/values/field/field_node.hpp"
#include "strategies/sma_crossover/sma_crossover.hpp"

#include <cmath>
#include <cstdio>
#include <ctime>
#include <memory>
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

// Relative tolerance: the two sides sum in a different order (rolling sum vs
// fresh sum), so bit-exact equality is not expected on metrics.
bool close(double a, double b, double relTol) {
    if (std::isnan(a) || std::isnan(b)) {
        return std::isnan(a) && std::isnan(b);
    }
    return std::fabs(a - b) <= relTol * std::fmax(1.0, std::fmax(std::fabs(a), std::fabs(b)));
}

// Same series as test_asserts.cpp: trend + sine, so the SMAs cross many times.
std::vector<st::Candle> sineCandles(int n, double scale) {
    std::vector<st::Candle> candles;
    candles.reserve(static_cast<std::size_t>(n));
    const std::time_t t0 = 1577836800;
    for (int k = 0; k < n; ++k) {
        const double c = 15000.0 * (1.0 + 0.0006 * k + 0.05 * std::sin(k / 12.0)) * scale;
        candles.push_back(st::Candle{t0 + static_cast<std::time_t>(k) * 86400, c, c, c, c, 1000.0});
    }
    return candles;
}

std::unique_ptr<st::ValueNode> smaOfClose(int period) {
    return std::make_unique<st::SmaNode>(std::make_unique<st::FieldNode>(st::Field::Close), period);
}

std::unique_ptr<st::BoolNode> fastVsSlow(int fast, int slow, st::CompareOp op) {
    return std::make_unique<st::CompareNode>(smaOfClose(fast), smaOfClose(slow), op);
}

st::RuleStrategy crossoverAsTree(int fast, int slow, const std::vector<st::Candle> &candles) {
    return st::RuleStrategy(fastVsSlow(fast, slow, st::CompareOp::Gt),
                            fastVsSlow(fast, slow, st::CompareOp::Lt), candles);
}

void testSmaNodeMatchesOracle(const std::vector<st::Candle> &candles) {
    std::printf("\n[1] SmaNode vs naive SMA\n");
    std::vector<double> closes;
    for (const st::Candle &c : candles) closes.push_back(c.closePrice);

    st::SmaNode node(std::make_unique<st::FieldNode>(st::Field::Close), 10);
    ok(node.prepare(candles) == 9, "lookback of SMA(close,10) is 9");
    ok(std::isnan(node.eval(candles, 8)), "value before warm-up is NaN");

    bool allMatch = true;
    for (int i = 9; i < static_cast<int>(candles.size()); ++i) {
        if (std::fabs(node.eval(candles, i) - naiveSma(closes, i, 10)) > 1e-12 * closes[i]) allMatch = false;
    }
    ok(allMatch, "every value matches the naive SMA at 1e-12 (relative)");

    st::SmaNode nested(smaOfClose(10), 5);
    ok(nested.prepare(candles) == 9 + 4, "SMA(SMA(close,10),5) lookback is a SUM: 13");
    ok(!std::isnan(nested.eval(candles, 13)) && std::isnan(nested.eval(candles, 12)),
       "nested SMA defined exactly from bar 13");
}

void testSignalsBarByBar(int fast, int slow, const std::vector<st::Candle> &candles) {
    std::printf("\n[2] signals bar by bar, SMA %d/%d\n", fast, slow);
    const st::SmaCrossover voieA(fast, slow);
    const st::RuleStrategy voieB = crossoverAsTree(fast, slow, candles);

    int mismatches = 0;
    int firstMismatch = -1;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        if (voieA.next(candles, i) != voieB.next(candles, i)) {
            if (firstMismatch < 0) firstMismatch = i;
            ++mismatches;
        }
    }
    if (mismatches > 0) std::printf("  %d mismatch(es), first at bar %d\n", mismatches, firstMismatch);
    ok(mismatches == 0, "Voie A and Voie B emit the same Signal on every bar");
}

void testBacktestMetrics(int fast, int slow, const std::vector<st::Candle> &candles) {
    std::printf("\n[3] full backtest, SMA %d/%d\n", fast, slow);
    st::Backtest bt;
    const st::SmaCrossover voieA(fast, slow);
    const st::RuleStrategy voieB = crossoverAsTree(fast, slow, candles);
    const st::Result a = bt.run(candles, voieA, 10000.0, 10.0);
    const st::Result b = bt.run(candles, voieB, 10000.0, 10.0);

    std::printf("  A: return %.6f%%  trades %zu   B: return %.6f%%  trades %zu\n",
                a.metrics.totalReturnPercent, a.trades.size(), b.metrics.totalReturnPercent, b.trades.size());
    ok(a.trades.size() == b.trades.size(), "same number of trades");
    ok(close(a.metrics.totalReturnPercent, b.metrics.totalReturnPercent, 1e-9), "same total return");
    ok(close(a.metrics.compoundAnnualGrowthRate, b.metrics.compoundAnnualGrowthRate, 1e-9), "same CAGR");
    ok(close(a.metrics.sharpe, b.metrics.sharpe, 1e-9), "same Sharpe");
    ok(close(a.metrics.maxDDPercent, b.metrics.maxDDPercent, 1e-9), "same max drawdown");
    ok(close(a.metrics.winRatePercent, b.metrics.winRatePercent, 1e-9), "same win rate");
    ok(close(a.metrics.profitFactor, b.metrics.profitFactor, 1e-9), "same profit factor");
    ok(close(a.equity.back(), b.equity.back(), 1e-9), "same final equity");
}

} // namespace

int main() {
    const std::vector<st::Candle> candles = sineCandles(400, 1.0);
    const std::vector<st::Candle> tinyPrices = sineCandles(400, 1.0 / 1048576.0); // memecoin-like scale

    testSmaNodeMatchesOracle(candles);
    testSignalsBarByBar(10, 30, candles);
    testSignalsBarByBar(10, 30, tinyPrices);
    testSignalsBarByBar(3, 7, candles);
    testBacktestMetrics(10, 30, candles);
    testBacktestMetrics(10, 30, tinyPrices);

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
