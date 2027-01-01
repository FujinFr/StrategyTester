// ÉCHAFAUDAGE — Voie B step 5: JSON rule -> AST.
//
//   JSON text ──parseRule──► { longRule, shortRule } ──RuleStrategy──► backtest
//
// Locks: the SMA 10/30 rule written as JSON gives the Voie A numbers; the
// schema examples parse and backtest; every malformed input
// throws invalid_argument naming the JSON path; NaN inside a series → Flat.
// Build: make test-parser

#include "engine_api.h"

#include "core/backtest.hpp"
#include "core/common_types/types.hpp"
#include "rules/parser/rule_parser.hpp"
#include "indicators/ad/ad_node.hpp"
#include "indicators/adosc/adosc_node.hpp"
#include "indicators/mfi/mfi_node.hpp"
#include "indicators/obv/obv_node.hpp"
#include "indicators/sar/sar_node.hpp"
#include "indicators/stoch/stoch_node.hpp"
#include "indicators/stochrsi/stochrsi_node.hpp"
#include "indicators/trange/trange_node.hpp"
#include "indicators/ultosc/ultosc_node.hpp"
#include "rules/rule_strategy.hpp"
#include "rules/values/field/field_node.hpp"
#include "strategies/sma_crossover/sma_crossover.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <ctime>
#include <fstream>
#include <memory>
#include <nlohmann/json.hpp>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

int checksRun = 0;
int checksFailed = 0;

void ok(bool condition, const std::string &what) {
    ++checksRun;
    if (condition) {
        std::printf("  [ok]   %s\n", what.c_str());
    } else {
        ++checksFailed;
        std::printf("  [FAIL] %s\n", what.c_str());
    }
}

// Same series as test_equivalence.cpp: trend + sine, the SMAs cross many times.
std::vector<st::Candle> sineCandles(int n) {
    std::vector<st::Candle> candles;
    const std::time_t t0 = 1577836800;
    for (int k = 0; k < n; ++k) {
        const double c = 15000.0 * (1.0 + 0.0006 * k + 0.05 * std::sin(k / 12.0));
        candles.push_back(st::Candle{t0 + static_cast<std::time_t>(k) * 86400, c, c * 1.01, c * 0.99, c, 1000.0});
    }
    return candles;
}

std::string readFile(const std::string &path) {
    std::ifstream in(path);
    std::stringstream buffer;
    buffer << in.rdbuf();
    return buffer.str();
}

// parses `json` and expects invalid_argument whose message contains `expected`
void expectError(const std::string &json, const std::string &expected) {
    std::string message = "(no exception)";
    try {
        (void)st::parseRule(json);
    } catch (const std::invalid_argument &e) {
        message = e.what();
    }
    ok(message.find(expected) != std::string::npos, "error \"" + expected + "\"  ← got: " + message);
}

const char *const kSma1030 = R"({
  "version": 1,
  "long":  { "type": "gt", "left": { "type": "sma", "period": 10 }, "right": { "type": "sma", "period": 30 } },
  "short": { "type": "lt", "left": { "type": "sma", "period": 10 }, "right": { "type": "sma", "period": 30 } }
})";

void testOracle(const std::vector<st::Candle> &candles) {
    std::printf("\n[1] SMA 10/30 as JSON = SmaCrossover(10,30)\n");
    st::ParsedRule rule = st::parseRule(kSma1030);
    const st::RuleStrategy voieB(std::move(rule.longRule), std::move(rule.shortRule), candles);
    const st::SmaCrossover voieA(10, 30);

    int mismatches = 0;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        if (voieA.next(candles, i) != voieB.next(candles, i)) ++mismatches;
    }
    ok(mismatches == 0, "same Signal on every bar");

    st::Backtest bt;
    const st::Result a = bt.run(candles, voieA, 10000.0, 10.0);
    const st::Result b = bt.run(candles, voieB, 10000.0, 10.0);
    std::printf("  A: %.6f%% %zu trades   B: %.6f%% %zu trades\n", a.metrics.totalReturnPercent, a.trades.size(),
                b.metrics.totalReturnPercent, b.trades.size());
    ok(a.trades.size() == b.trades.size(), "same number of trades");
    ok(std::fabs(a.metrics.totalReturnPercent - b.metrics.totalReturnPercent) < 1e-9, "same total return");
}

void testExamples(const std::vector<st::Candle> &candles) {
    std::printf("\n[2] schema/examples\n");
    const std::string dir = SCHEMA_EXAMPLES_DIR;
    for (const char *name : {"01-sma-crossover.json", "02-rsi-mean-reversion.json", "03-macd-filtre-tendance.json",
                             "04-bollinger-volume.json", "05-stoch-filtre-volatilite.json", "06-breakout-volume.json",
                             "07-tendance-adx.json", "08-momentum-90.json", "09-accumulation-obv.json",
                             "10-tendance-calme.json"}) {
        bool ran = false;
        st::Result result{};
        try {
            st::ParsedRule rule = st::parseRule(readFile(dir + "/" + name));
            const st::RuleStrategy strat(std::move(rule.longRule), std::move(rule.shortRule), candles);
            st::Backtest bt;
            result = bt.run(candles, strat, 10000.0, 10.0);
            ran = true;
        } catch (const std::exception &e) {
            std::printf("  %s: %s\n", name, e.what());
        }
        ok(ran, std::string(name) + " parses, builds a RuleStrategy and backtests");
        // winRate / Sharpe are left out on purpose: they are NaN by design on a run without trades
        ok(ran && std::isfinite(result.metrics.totalReturnPercent) && std::isfinite(result.metrics.maxDDPercent) &&
               !result.equity.empty() && std::isfinite(result.equity.back()),
           std::string(name) + ": total return, max drawdown and final equity are finite");
        std::printf("  %s: %.4f%%  %zu trades\n", name, result.metrics.totalReturnPercent, result.trades.size());
        if (std::string(name) == "03-macd-filtre-tendance.json") {
            ok(!result.trades.empty(), "03 (macd crossover + trend filter) trades at least once: the rule is alive");
        }
    }
}

void testDefaults(const std::vector<st::Candle> &candles) {
    std::printf("\n[3] defaults\n");
    st::ParsedRule noShort = st::parseRule(
        R"({"version":1,"long":{"type":"gt","left":{"type":"field","name":"close"},"right":{"type":"const","value":0}}})");
    ok(noShort.shortRule == nullptr, "short absent → null short rule (never short)");

    // source absent = close: the two rules must agree on every bar
    st::ParsedRule implicit = st::parseRule(
        R"({"version":1,"long":{"type":"gt","left":{"type":"field","name":"close"},"right":{"type":"ema","period":7}}})");
    st::ParsedRule explicitClose = st::parseRule(
        R"({"version":1,"long":{"type":"gt","left":{"type":"field","name":"close"},
            "right":{"type":"ema","period":7,"source":{"type":"field","name":"close"}}}})");
    const st::RuleStrategy a(std::move(implicit.longRule), nullptr, candles);
    const st::RuleStrategy b(std::move(explicitClose.longRule), nullptr, candles);
    bool same = true;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) same = same && a.next(candles, i) == b.next(candles, i);
    ok(same, "source absent = {field: close}");

    // every node kind at once, nested: and/or/not, between, rising, cross, arith, rsi, atr
    st::ParsedRule all = st::parseRule(R"({"version":1,
      "long":{"type":"and","operands":[
        {"type":"crosses_above","left":{"type":"ema","period":5},"right":{"type":"sma","period":20}},
        {"type":"between","value":{"type":"rsi","period":14},"low":{"type":"const","value":30},"high":{"type":"const","value":70}},
        {"type":"not","operand":{"type":"gt","left":{"type":"atr","period":14},
          "right":{"type":"mul","left":{"type":"sma","period":50,"source":{"type":"atr","period":14}},"right":{"type":"const","value":2}}}},
        {"type":"or","operands":[{"type":"rising","source":{"type":"sma","period":10},"lookback":3},
                                 {"type":"lte","left":{"type":"field","name":"low"},"right":{"type":"field","name":"open"}}]}]}})");
    const st::RuleStrategy everything(std::move(all.longRule), nullptr, candles);
    // lookback = max(cross: 19+1, rsi 14, sma(atr): 14+49, rising: 9+3) = 63 → bar 62 Flat
    ok(everything.next(candles, 62) == st::Signal::Flat, "nested rule builds; warm-up = 63 bars (sma(atr) in series)");
}

void testErrors() {
    std::printf("\n[4] malformed input → invalid_argument with the JSON path\n");
    expectError("{not json", "$: invalid JSON");
    expectError("[1,2]", "$: expected an object");
    expectError(R"({"long":{"type":"gt"}})", "$: missing \"version\"");
    expectError(R"({"version":2,"long":{}})", "version: expected 1");
    expectError(R"({"version":1})", "$: missing \"long\"");
    expectError(R"({"version":1,"long":{"type":"foo"}})", "long.type: 'foo' is not a condition");
    expectError(R"({"version":1,"long":42})", "long: expected a node object");
    expectError(R"({"version":1,"long":{"left":1}})", "long: missing \"type\"");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":10}}})", "long: missing \"right\"");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"bar"},"right":{"type":"const","value":1}}})",
                "long.left.type: unknown 'bar'");
    // every schema type is built now: "not implemented yet" no longer exists
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"ichimoku"},"right":{"type":"const","value":1}}})",
                "long.left.type: unknown 'ichimoku'");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":0},"right":{"type":"const","value":1}}})",
                "long.left.period: must be in [1, 5000], got 0");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":6000},"right":{"type":"const","value":1}}})",
                "long.left.period: must be in [1, 5000], got 6000");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":14.5},"right":{"type":"const","value":1}}})",
                "long.left.period: expected an integer");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":"14"},"right":{"type":"const","value":1}}})",
                "long.left.period: expected an integer");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"field","name":"vwap"},"right":{"type":"const","value":1}}})",
                "long.left.name: expected open|high|low|close|volume");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"const","value":"3"},"right":{"type":"const","value":1}}})",
                "long.left.value: expected a finite number");
    expectError(R"({"version":1,"long":{"type":"and","operands":[{"type":"gt","left":{"type":"const","value":1},"right":{"type":"const","value":0}}]}})",
                "long.operands: expected an array of 2 to 16");
    expectError(R"({"version":1,"long":{"type":"and","operands":[
        {"type":"gt","left":{"type":"const","value":1},"right":{"type":"const","value":0}},
        {"type":"lt","left":{"type":"rsi","period":1},"right":{"type":"const","value":0}}]}})",
                "long.operands[1].left: RsiNode: period must be in [2"); // TA-Lib's minimum, from the ctor, with the path
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":5},"right":{"type":"const","value":1}},
        "short":{"type":"sma","period":5}})",
                "short.type: 'sma' is not a condition");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"gt","left":{"type":"const","value":1},"right":{"type":"const","value":0}},"right":{"type":"const","value":1}}})",
                "long.left.type: unknown 'gt'");
    expectError(R"({"version":1,"long":{"type":"between","value":{"type":"const","value":1},"low":{"type":"const","value":0},
        "high":{"type":"const","value":2},"inclusive":"yes"}})",
                "long.inclusive: expected a boolean");
    expectError(R"({"version":1,"long":{"type":"rising","source":{"type":"sma","period":5},"lookback":0}})",
                "long.lookback: must be in [1, 5000]");
}

void testHardening() {
    std::printf("\n[4b] hardening against an untrusted producer (LLM)\n");
    // 100 nested "not" (fits the 64 KB / 256-node caps): refused by the depth cap, not the stack
    std::string deep;
    for (int k = 0; k < 100; ++k) deep += R"({"type":"not","operand":)";
    deep += R"({"type":"gt","left":{"type":"const","value":1},"right":{"type":"const","value":0}})";
    for (int k = 0; k < 100; ++k) deep += "}";
    expectError(R"({"version":1,"long":)" + deep + "}", "nested deeper than 64 levels");
    // and a 10 000-deep payload is stopped even earlier, by the size cap
    std::string huge;
    for (int k = 0; k < 10000; ++k) huge += R"({"type":"not","operand":)";
    expectError(R"({"version":1,"long":)" + huge, "bytes, max 65536");

    // typos must not fall back silently to a default
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":5,"sources":{"type":"field","name":"high"}},"right":{"type":"const","value":1}}})",
                "long.left.sources: unknown key");
    expectError(R"({"version":1,"long":{"type":"between","value":{"type":"const","value":1},"low":{"type":"const","value":0},
        "high":{"type":"const","value":2},"inclusif":false}})",
                "long.inclusif: unknown key");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"const","value":1},"right":{"type":"const","value":0}},"shrt":{}})",
                "$.shrt: unknown key");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":18446744073709551615},"right":{"type":"const","value":1}}})",
                "got 18446744073709551615");
}

void testNanPropagation(const std::vector<st::Candle> &candles) {
    std::printf("\n[5] NaN in an indicator's source → clear error, not a silent Flat to the end (decision 22/11/2026)\n");
    // close / (close - close) = x/0 → NaN (ArithNode) → SMA of NaN = NaN → gt is false
    st::ParsedRule rule = st::parseRule(R"({"version":1,
      "long":{"type":"gt","left":{"type":"sma","period":3,
        "source":{"type":"div","left":{"type":"field","name":"close"},
                  "right":{"type":"sub","left":{"type":"field","name":"close"},"right":{"type":"field","name":"close"}}}},
        "right":{"type":"const","value":0}}})");
    std::string message;
    try {
        const st::RuleStrategy strat(std::move(rule.longRule), nullptr, candles);
    } catch (const std::invalid_argument &e) {
        message = e.what();
    }
    ok(message.find("source is NaN at bar") != std::string::npos, "sma(x/0) → invalid_argument \"" + message + "\"");

    // a NaN read directly by a condition (no indicator) → that bar is Flat, never Long through not()
    st::ParsedRule direct = st::parseRule(R"({"version":1,
      "long":{"type":"not","operand":{"type":"gt","left":{"type":"div","left":{"type":"field","name":"close"},
        "right":{"type":"sub","left":{"type":"field","name":"high"},"right":{"type":"field","name":"high"}}},
        "right":{"type":"const","value":0}}}})");
    const st::RuleStrategy strat(std::move(direct.longRule), nullptr, candles);
    int longs = 0;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) longs += strat.next(candles, i) == st::Signal::Long;
    ok(longs == 0, "not(close/0 > 0) is never Long (NaN guard in not)");
}

} // namespace

void testPeriodFamily(const std::vector<st::Candle> &candles) {
    std::printf("\n[7] every single-period type of the schema parses, with TA-Lib's lookback\n");
    const std::pair<const char *, int> types[] = {
        {"wma", 2}, {"dema", 4}, {"tema", 6}, {"trima", 2}, {"kama", 3}, {"linearreg", 2}, {"stddev", 2},
        {"max", 2}, {"min", 2}, {"sum", 2}, {"roc", 3}, {"rocp", 3}, {"mom", 3}, {"cmo", 3}, {"trix", 7},
        {"natr", 3}, {"adx", 5}, {"adxr", 7}, {"cci", 2}, {"willr", 2}, {"dx", 3}};
    for (const auto &[type, lookback] : types) {
        st::ParsedRule rule = st::parseRule(std::string(R"({"version":1,"long":{"type":"gt","left":{"type":")") + type +
                                            R"(","period":3},"right":{"type":"const","value":0}}})");
        ok(rule.longRule->prepare(candles) == lookback, std::string(type) + ": parsed, lookback " + std::to_string(lookback));
    }
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"cmo","period":1},"right":{"type":"const","value":0}}})",
                "long.left: CmoNode");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"adx","period":3,"source":{"type":"field","name":"close"}},"right":{"type":"const","value":0}}})",
                "long.left.source: unknown key");
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"wma","period":3,"lookback":2},"right":{"type":"const","value":0}}})",
                "lookback");
}

// wraps a value node in a minimal rule: long = (node > 0)
std::string gtZero(const std::string &valueNode) {
    return R"({"version":1,"long":{"type":"gt","left":)" + valueNode + R"(,"right":{"type":"const","value":0}}})";
}

void testMultiOutput(const std::vector<st::Candle> &candles) {
    std::printf("\n[8] multi-output indicators (macd, bbands): defaults, output, errors\n");
    // defaults of the schema: MACD 12/26/9 → lookback 25 + 8
    st::ParsedRule macd = st::parseRule(gtZero(R"({"type":"macd","output":"hist"})"));
    ok(macd.longRule->prepare(candles) == 33, "macd without periods: defaults 12/26/9, lookback 33");
    st::ParsedRule custom = st::parseRule(gtZero(R"({"type":"macd","fast_period":5,"slow_period":13,"signal_period":4,"output":"signal"})"));
    ok(custom.longRule->prepare(candles) == 15, "macd 5/13/4: lookback 15");

    // the three outputs are three different series (output really selects)
    st::ParsedRule m = st::parseRule(R"({"version":1,"long":{"type":"crosses_above",
        "left":{"type":"macd","output":"macd"},"right":{"type":"macd","output":"signal"}}})");
    const st::RuleStrategy cross(std::move(m.longRule), nullptr, candles);
    int longs = 0;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) longs += cross.next(candles, i) == st::Signal::Long;
    ok(longs > 0, "macd crosses_above its signal at least once on the sine series (outputs differ)");

    st::ParsedRule bb = st::parseRule(gtZero(R"({"type":"bbands","period":20,"output":"lower"})"));
    ok(bb.longRule->prepare(candles) == 19, "bbands 20 (stddev defaults 2/2): lookback 19");
    // close > upper band is rarer than close > lower band: the output changes the result
    st::ParsedRule above = st::parseRule(R"({"version":1,"long":{"type":"gt","left":{"type":"field","name":"close"},
        "right":{"type":"bbands","period":20,"output":"upper"}}})");
    st::ParsedRule over = st::parseRule(R"({"version":1,"long":{"type":"gt","left":{"type":"field","name":"close"},
        "right":{"type":"bbands","period":20,"output":"lower"}}})");
    const st::RuleStrategy ua(std::move(above.longRule), nullptr, candles), lo(std::move(over.longRule), nullptr, candles);
    int nUpper = 0, nLower = 0;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        nUpper += ua.next(candles, i) == st::Signal::Long;
        nLower += lo.next(candles, i) == st::Signal::Long;
    }
    ok(nUpper < nLower, "close > upper is rarer than close > lower");

    expectError(gtZero(R"({"type":"macd"})"), "long.left: missing \"output\"");
    expectError(gtZero(R"({"type":"macd","output":"upper"})"), "long.left.output: expected macd|signal|hist");
    expectError(gtZero(R"({"type":"macd","output":1})"), "long.left.output: expected macd|signal|hist");
    expectError(gtZero(R"({"type":"macd","fast_period":26,"slow_period":12,"output":"macd"})"),
                "long.left: MacdNode: fast_period (26) must be < slow_period (12)");
    expectError(gtZero(R"({"type":"macd","fast_period":0,"output":"macd"})"), "long.left.fast_period: must be in [1, 5000], got 0");
    expectError(gtZero(R"({"type":"macd","period":12,"output":"macd"})"), "long.left.period: unknown key");
    expectError(gtZero(R"({"type":"bbands","output":"upper"})"), "long.left: missing \"period\"");
    expectError(gtZero(R"({"type":"bbands","period":20,"output":"macd"})"), "long.left.output: expected upper|middle|lower");
    expectError(gtZero(R"({"type":"bbands","period":20,"stddev_up":0,"output":"upper"})"),
                "long.left.stddev_up: must be in ]0, 1000]");
    expectError(gtZero(R"({"type":"bbands","period":20,"stddev_down":1001,"output":"lower"})"),
                "long.left.stddev_down: must be in ]0, 1000]");
    expectError(gtZero(R"({"type":"bbands","period":20,"stddev_up":"2","output":"upper"})"),
                "long.left.stddev_up: expected a number");
    expectError(gtZero(R"({"type":"bbands","period":1,"output":"upper"})"), "long.left: BbandsNode: period must be in [2");
    expectError(gtZero(R"({"type":"bbands","period":20,"stdev_up":2,"output":"upper"})"), "long.left.stdev_up: unknown key");
}

// rule "long = op(left, right)"
static std::string cmpRule(const std::string &op, const std::string &left, const std::string &right) {
    return R"({"version":1,"long":{"type":")" + op + R"(","left":)" + left + R"(,"right":)" + right + "}}";
}

static std::string macdOut(const std::string &params, const std::string &output) {
    return R"({"type":"macd",)" + params + R"("output":")" + output + R"("})";
}

static std::string bbandsOut(const std::string &params, const std::string &output) {
    return R"({"type":"bbands","period":20,)" + params + R"("output":")" + output + R"("})";
}

static const std::string kZero = R"({"type":"const","value":0})";

static std::vector<st::Signal> signalsOf(const std::string &ruleJson, const std::vector<st::Candle> &candles) {
    st::ParsedRule rule = st::parseRule(ruleJson);
    const st::RuleStrategy strat(std::move(rule.longRule), nullptr, candles);
    std::vector<st::Signal> out;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) out.push_back(strat.next(candles, i));
    return out;
}

static int longsIn(const std::vector<st::Signal> &signals) {
    int n = 0;
    for (st::Signal s : signals) n += s == st::Signal::Long;
    return n;
}

// The parser must wire every key to the right constructor argument. Lookbacks cannot show that (MACD's does not depend
// on fast, BBANDS' not on the widths), so these compare WHAT the rules decide, bar by bar.
void testMultiOutputWiring(const std::vector<st::Candle> &candles) {
    std::printf("\n[9] macd / bbands: every key and every output reaches the right node\n");
    const int n = static_cast<int>(candles.size());

    // defaults of the schema = the explicit values, and an explicit fast_period really changes the decision
    const auto byDefault = signalsOf(cmpRule("gt", macdOut("", "hist"), kZero), candles);
    ok(byDefault == signalsOf(cmpRule("gt", macdOut(R"("fast_period":12,"slow_period":26,"signal_period":9,)", "hist"), kZero), candles),
       "macd without periods decides like macd 12/26/9 on every bar");
    ok(longsIn(byDefault) > 0 && longsIn(byDefault) < n, "the macd hist > 0 rule is neither always nor never true (the comparison is meaningful)");
    ok(byDefault != signalsOf(cmpRule("gt", macdOut(R"("fast_period":5,)", "hist"), kZero), candles), "fast_period 5 changes the decision (the key is read)");
    ok(signalsOf(cmpRule("gt", macdOut(R"("fast_period":5,"slow_period":13,"signal_period":4,)", "signal"), kZero), candles) !=
           signalsOf(cmpRule("gt", macdOut(R"("fast_period":12,"slow_period":13,"signal_period":4,)", "signal"), kZero), candles),
       "macd 5/13/4 differs from 12/13/4 (fast_period reaches the node)");
    ok(byDefault != signalsOf(cmpRule("gt", macdOut(R"("signal_period":3,)", "hist"), kZero), candles), "signal_period 3 changes the decision");

    // outputs: hist = macd - signal, so hist > 0  <=>  macd > signal (exact: a - b > 0 iff a > b)
    ok(byDefault == signalsOf(cmpRule("gt", macdOut("", "macd"), macdOut("", "signal")), candles),
       "macd hist > 0 decides like macd > signal on every bar (pins macd, signal and hist)");
    ok(byDefault != signalsOf(cmpRule("lt", macdOut("", "macd"), macdOut("", "signal")), candles), "...and not like macd < signal");

    // source: a constant volume gives a flat MACD (hist = 0), the default (close) does not; a source adds its lookback
    ok(longsIn(signalsOf(cmpRule("gt", macdOut(R"("source":{"type":"field","name":"volume"},)", "hist"), kZero), candles)) == 0,
       "macd of the (constant) volume: hist is 0, never > 0 (the source key is read)");
    st::ParsedRule nested = st::parseRule(cmpRule("gt", macdOut(R"("source":{"type":"sma","period":2},)", "hist"), kZero));
    ok(nested.longRule->prepare(candles) == 34, "macd with an sma(2) source: lookback 33 + 1");

    // bbands: output, widths, default widths
    const std::string upper = bbandsOut("", "upper"), middle = bbandsOut("", "middle"), lower = bbandsOut("", "lower");
    ok(longsIn(signalsOf(cmpRule("gt", upper, middle), candles)) == n - 19, "bbands upper > middle on every bar after the warm-up");
    ok(longsIn(signalsOf(cmpRule("lt", lower, middle), candles)) == n - 19, "bbands lower < middle on every bar after the warm-up");
    ok(longsIn(signalsOf(cmpRule("gt", lower, middle), candles)) == 0, "bbands lower > middle never (outputs are not swapped)");
    const std::string sma20 = R"({"type":"sma","period":20})", closeNode = R"({"type":"field","name":"close"})";
    ok(signalsOf(cmpRule("gt", closeNode, middle), candles) == signalsOf(cmpRule("gt", closeNode, sma20), candles),
       "close > bbands middle decides like close > sma(20)");

    const auto defaults = signalsOf(cmpRule("gt", closeNode, upper), candles);
    ok(defaults == signalsOf(cmpRule("gt", closeNode, bbandsOut(R"("stddev_up":2,"stddev_down":2,)", "upper")), candles),
       "bbands without widths decides like widths 2/2");
    ok(defaults != signalsOf(cmpRule("gt", closeNode, bbandsOut(R"("stddev_up":0.5,)", "upper")), candles), "stddev_up 0.5 changes the decision");
    // upper - middle = stddev_up * sigma, middle - lower = stddev_down * sigma: the two widths must not be swapped
    const auto upperWider = [&](const std::string &widths) {
        return longsIn(signalsOf(cmpRule("gt", R"({"type":"sub","left":)" + bbandsOut(widths, "upper") + R"(,"right":)" + middle + "}",
                                         R"({"type":"sub","left":)" + middle + R"(,"right":)" + bbandsOut(widths, "lower") + "}"),
                                 candles));
    };
    ok(upperWider(R"("stddev_up":3,"stddev_down":1,)") == n - 19, "stddev_up 3 / stddev_down 1: the upper band is wider than the lower one");
    ok(upperWider(R"("stddev_up":1,"stddev_down":3,)") == 0, "stddev_up 1 / stddev_down 3: the upper band is narrower than the lower one");
    st::ParsedRule nestedBands = st::parseRule(cmpRule("gt", closeNode, bbandsOut(R"("source":{"type":"sma","period":3},)", "upper")));
    ok(nestedBands.longRule->prepare(candles) == 21, "bbands 20 with an sma(3) source: lookback 19 + 2");

    // bounds
    st::ParsedRule edge = st::parseRule(cmpRule("gt", closeNode, bbandsOut(R"("stddev_up":1000,"stddev_down":1000,)", "upper")));
    ok(edge.longRule != nullptr, "stddev 1000 (inclusive bound) is accepted");
    expectError(cmpRule("gt", bbandsOut(R"("stddev_down":-1,)", "lower"), kZero), "long.left.stddev_down: must be in ]0, 1000]");
    expectError(cmpRule("gt", macdOut(R"("fast_period":1,)", "macd"), kZero), "long.left: MacdNode fast_period: period must be in [2");
    expectError(cmpRule("gt", macdOut(R"("signal_period":0,)", "macd"), kZero), "long.left.signal_period: must be in [1, 5000], got 0");
    ok(signalsOf(cmpRule("gt", macdOut(R"("fast_period":3,"slow_period":8,"signal_period":1,)", "hist"), kZero), candles) ==
           std::vector<st::Signal>(n, st::Signal::Flat),
       "macd with signal_period 1: hist is exactly 0, never > 0");
}

// number of bars where `rule` (a long-only rule) says Long
int countLongs(const std::string &ruleJson, const std::vector<st::Candle> &candles) {
    st::ParsedRule rule = st::parseRule(ruleJson);
    const st::RuleStrategy strat(std::move(rule.longRule), nullptr, candles);
    int longs = 0;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) longs += strat.next(candles, i) == st::Signal::Long;
    return longs;
}

// the same Signal on every bar for two long-only rules
bool sameSignals(const std::string &a, const std::string &b, const std::vector<st::Candle> &candles) {
    st::ParsedRule ra = st::parseRule(a), rb = st::parseRule(b);
    const st::RuleStrategy sa(std::move(ra.longRule), nullptr, candles), sb(std::move(rb.longRule), nullptr, candles);
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        if (sa.next(candles, i) != sb.next(candles, i)) return false;
    }
    return true;
}

// long = (node > 50) / (node < 50): both sides of the 0..100 oscillators, so a swapped output or period shows
std::string gtFifty(const std::string &valueNode) {
    return R"({"version":1,"long":{"type":"gt","left":)" + valueNode + R"(,"right":{"type":"const","value":50}}})";
}
std::string ltFifty(const std::string &valueNode) {
    return R"({"version":1,"long":{"type":"lt","left":)" + valueNode + R"(,"right":{"type":"const","value":50}}})";
}

// The rule "valueNode > 50" parsed from JSON must say Long exactly where a node built by hand (`make`) is > 50
// after its warm-up. Anchors every default, every key → constructor argument, and k vs d. The guard first:
// the rule must be true on some bars and below 50 on others, else the comparison proves nothing.
template <typename MakeNode>
void expectSameAsHandBuilt(const std::string &label, const std::string &valueNode, MakeNode make,
                           const std::vector<st::Candle> &candles) {
    ok(countLongs(gtFifty(valueNode), candles) > 0 && countLongs(ltFifty(valueNode), candles) > 0,
       label + ": guard, '> 50' and '< 50' both happen on the sine series");
    st::ParsedRule rule = st::parseRule(gtFifty(valueNode));
    const st::RuleStrategy strat(std::move(rule.longRule), nullptr, candles);
    std::unique_ptr<st::ValueNode> node = make();
    const int lookback = node->prepare(candles);
    bool same = true;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        const bool byHand = i >= lookback && node->eval(candles, i) > 50.0;
        same = same && (strat.next(candles, i) == st::Signal::Long) == byHand;
    }
    ok(same, label + ": parsed rule = node built by hand, on every bar");
}

// schema/examples/05 (stoch + SMA of ATR) runs end to end with finite numbers
void testExample05Runs(const std::vector<st::Candle> &candles) {
    std::printf("\n[2b] example 05 (stoch) runs a backtest\n");
    st::ParsedRule rule = st::parseRule(readFile(std::string(SCHEMA_EXAMPLES_DIR) + "/05-stoch-filtre-volatilite.json"));
    const st::RuleStrategy strat(std::move(rule.longRule), std::move(rule.shortRule), candles);
    st::Backtest bt;
    const st::Result r = bt.run(candles, strat, 10000.0, 10.0);
    std::printf("  05: %.4f%% return, %zu trades, maxDD %.4f%%\n", r.metrics.totalReturnPercent, r.trades.size(), r.metrics.maxDDPercent);
    ok(std::isfinite(r.metrics.totalReturnPercent) && std::isfinite(r.metrics.maxDDPercent), "example 05: total return and max drawdown are finite");
    // its stoch zone alone fires on this series: the backtest above does not hang on an always-false rule
    ok(countLongs(R"({"version":1,"long":{"type":"between","value":{"type":"stoch","fastk_period":14,"slowk_period":3,"slowd_period":3,"output":"k"},
        "low":{"type":"const","value":0},"high":{"type":"const","value":25}}})", candles) > 0,
       "example 05: between(stoch k, 0, 25) alone is true on some bars");
}

// schema/examples/06: Long exactly on the bars that reach the 20-bar high with a volume well above its average
void testExample06Fires() {
    std::printf("\n[2c] example 06 (breakout) fires on the breakout bars only\n");
    std::vector<st::Candle> candles;
    for (int k = 0; k < 40; ++k) candles.push_back({1577836800 + k * 86400, 100, 100, 100, 100, 1000});
    const auto bar = [&candles](int i, double close, double volume) {
        candles[i].openPrice = candles[i].highest = candles[i].lowest = candles[i].closePrice = close;
        candles[i].volume = volume;
    };
    bar(30, 110, 3000); // new high, high volume
    bar(31, 111, 1000); // new high, usual volume
    bar(32, 105, 5000); // high volume, below the high
    bar(33, 111, 9000); // equals the high: max() includes the current bar, hence gte
    st::ParsedRule rule = st::parseRule(readFile(std::string(SCHEMA_EXAMPLES_DIR) + "/06-breakout-volume.json"));
    const st::RuleStrategy strat(std::move(rule.longRule), std::move(rule.shortRule), candles);
    std::vector<int> longs;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        if (strat.next(candles, i) == st::Signal::Long) longs.push_back(i);
    }
    ok(longs == std::vector<int>{30, 33}, "example 06: Long on bars 30 and 33 only");
}

// schema/examples/07 to 10: on a rise, a flat stretch then a fall, each takes the side its description says
void testExamples07To10Sides() {
    std::printf("\n[2d] examples 07 to 10 take the side they describe\n");
    std::vector<st::Candle> candles;
    double price = 100.0;
    for (int k = 0; k < 600; ++k) {
        const double drift = k < 200 ? 1.01 : k < 400 ? (k % 2 == 0 ? 1.002 : 1.0 / 1.002) : 0.99;
        price *= drift;
        // the candles get narrower during the rise: volatility under its own average
        const double range = k < 200 ? 0.03 - 0.0001 * k : 0.01;
        candles.push_back({1577836800 + k * 86400, price, price * (1 + range), price * (1 - range), price, 1000});
    }
    const auto signals = [&candles](const char *name, int from, int to) {
        st::ParsedRule rule = st::parseRule(readFile(std::string(SCHEMA_EXAMPLES_DIR) + "/" + name));
        const st::RuleStrategy strat(std::move(rule.longRule), std::move(rule.shortRule), candles);
        std::vector<int> count(3, 0); // flat, long, short
        for (int i = from; i < to; ++i) {
            const st::Signal s = strat.next(candles, i);
            ++count[s == st::Signal::Long ? 1 : s == st::Signal::Short ? 2 : 0];
        }
        return count;
    };
    const std::vector<int> allFlat{50, 0, 0}, allLong{0, 50, 0}, allShort{0, 0, 50};
    ok(signals("07-tendance-adx.json", 145, 195) == allLong, "example 07: long in the rise");
    ok(signals("07-tendance-adx.json", 345, 395) == allFlat, "example 07: out of a market without direction");
    ok(signals("07-tendance-adx.json", 545, 595) == allShort, "example 07: short in the fall");
    ok(signals("08-momentum-90.json", 145, 195) == allLong, "example 08: long in the rise");
    ok(signals("08-momentum-90.json", 545, 595) == allShort, "example 08: short in the fall");
    ok(signals("09-accumulation-obv.json", 145, 195) == allLong, "example 09: long while the volume is on the rises");
    ok(signals("09-accumulation-obv.json", 545, 595) == allFlat, "example 09: out of the fall, never short");
    ok(signals("10-tendance-calme.json", 145, 195) == allLong, "example 10: long in a rise that calms down");
    ok(signals("10-tendance-calme.json", 545, 595) == allFlat, "example 10: out of the fall, never short");
}

void testMultiOutputWave2(const std::vector<st::Candle> &candles) {
    std::printf("\n[10] multi-output indicators, wave 2 (stoch, stochrsi, aroon): defaults, output, errors\n");
    // stoch: defaults 14/3/3 → lookback 13 + 2 + 2 = 17, for both outputs
    for (const char *output : {"k", "d"}) {
        st::ParsedRule s = st::parseRule(gtZero(std::string(R"({"type":"stoch","output":")") + output + R"("})"));
        ok(s.longRule->prepare(candles) == 17, std::string("stoch without periods: defaults 14/3/3, lookback 17 (output ") + output + ")");
    }
    st::ParsedRule stoch = st::parseRule(gtZero(R"({"type":"stoch","fastk_period":5,"slowk_period":3,"slowd_period":4,"output":"d"})"));
    ok(stoch.longRule->prepare(candles) == 9, "stoch 5/3/4: lookback 4 + 2 + 3 = 9");

    // stochrsi: defaults 14/5/3 → lookback 14 + 4 + 2 = 20 (TA-Lib's own defaults, decided 2026-12-10)
    st::ParsedRule srsi = st::parseRule(gtZero(R"({"type":"stochrsi","output":"k"})"));
    ok(srsi.longRule->prepare(candles) == 20, "stochrsi without periods: defaults 14/5/3, lookback 20");
    st::ParsedRule srsiCustom = st::parseRule(gtZero(R"({"type":"stochrsi","period":7,"fastk_period":4,"fastd_period":2,"output":"d"})"));
    ok(srsiCustom.longRule->prepare(candles) == 7 + 3 + 1, "stochrsi 7/4/2: lookback 11");
    st::ParsedRule srsiSource = st::parseRule(gtZero(R"({"type":"stochrsi","source":{"type":"sma","period":3},"output":"k"})"));
    ok(srsiSource.longRule->prepare(candles) == 2 + 20, "stochrsi on sma(3): the source's lookback is added (2 + 20)");

    // aroon: period required, lookback = period, for the three outputs
    for (const char *output : {"up", "down", "osc"}) {
        st::ParsedRule a = st::parseRule(gtZero(std::string(R"({"type":"aroon","period":25,"output":")") + output + R"("})"));
        ok(a.longRule->prepare(candles) == 25, std::string("aroon 25: lookback 25 (output ") + output + ")");
    }

    // defaults and keys compared by VALUE (a lookback sum cannot tell 14/3/3 from 14/2/4, nor slowk from slowd):
    // each parsed rule "x > 50" must equal the same rule on a node built by hand, for k AND for d
    using st::StochOutput;
    const std::pair<const char *, StochOutput> outputs[] = {{"k", StochOutput::K}, {"d", StochOutput::D}};
    for (const auto &[name, o] : outputs) {
        const std::string out = std::string(R"(,"output":")") + name + R"("})";
        const std::string tag = std::string(" (") + name + ")";
        expectSameAsHandBuilt("stoch defaults 14/3/3" + tag, R"({"type":"stoch")" + out,
                              [o] { return std::make_unique<st::StochNode>(14, 3, 3, o); }, candles);
        expectSameAsHandBuilt("stoch 5/3/4" + tag, R"({"type":"stoch","fastk_period":5,"slowk_period":3,"slowd_period":4)" + out,
                              [o] { return std::make_unique<st::StochNode>(5, 3, 4, o); }, candles);
        expectSameAsHandBuilt("stochrsi defaults 14/5/3" + tag, R"({"type":"stochrsi")" + out,
                              [o] { return std::make_unique<st::StochRsiNode>(std::make_unique<st::FieldNode>(st::Field::Close), 14, 5, 3, o); }, candles);
        expectSameAsHandBuilt("stochrsi 7/4/2" + tag, R"({"type":"stochrsi","period":7,"fastk_period":4,"fastd_period":2)" + out,
                              [o] { return std::make_unique<st::StochRsiNode>(std::make_unique<st::FieldNode>(st::Field::Close), 7, 4, 2, o); }, candles);
        // defaults written out in full = defaults left out
        ok(sameSignals(gtFifty(R"({"type":"stoch")" + out),
                       gtFifty(R"({"type":"stoch","fastk_period":14,"slowk_period":3,"slowd_period":3)" + out), candles),
           "stoch: explicit 14/3/3 gives the same signals as the defaults" + tag);
        ok(sameSignals(gtFifty(R"({"type":"stochrsi")" + out),
                       gtFifty(R"({"type":"stochrsi","period":14,"fastk_period":5,"fastd_period":3)" + out), candles),
           "stochrsi: explicit 14/5/3 gives the same signals as the defaults" + tag);
    }

    // "output" really selects: k and d, up and down are different series, osc = up - down
    ok(countLongs(R"({"version":1,"long":{"type":"crosses_above","left":{"type":"stoch","output":"k"},"right":{"type":"stoch","output":"d"}}})", candles) > 0,
       "stoch k crosses_above stoch d at least once on the sine series (outputs differ)");
    const std::string upAboveDown = R"({"version":1,"long":{"type":"gt","left":{"type":"aroon","period":25,"output":"up"},"right":{"type":"aroon","period":25,"output":"down"}}})";
    const std::string downAboveUp = R"({"version":1,"long":{"type":"gt","left":{"type":"aroon","period":25,"output":"down"},"right":{"type":"aroon","period":25,"output":"up"}}})";
    ok(countLongs(upAboveDown, candles) > 0 && countLongs(downAboveUp, candles) > 0, "aroon up > down and down > up both happen (sine series)");
    ok(sameSignals(upAboveDown, gtZero(R"({"type":"aroon","period":25,"output":"osc"})"), candles), "aroon osc > 0 gives the same signals as up > down on every bar");
    ok(countLongs(R"({"version":1,"long":{"type":"crosses_above","left":{"type":"stochrsi","output":"k"},"right":{"type":"stochrsi","output":"d"}}})", candles) > 0,
       "stochrsi k crosses_above stochrsi d at least once (outputs differ)");

    // output errors, with the JSON path
    expectError(gtZero(R"({"type":"stoch"})"), "long.left: missing \"output\"");
    expectError(gtZero(R"({"type":"stoch","output":"up"})"), "long.left.output: expected k|d");
    expectError(gtZero(R"({"type":"stoch","output":1})"), "long.left.output: expected k|d");
    expectError(gtZero(R"({"type":"stochrsi"})"), "long.left: missing \"output\"");
    expectError(gtZero(R"({"type":"stochrsi","output":"macd"})"), "long.left.output: expected k|d");
    expectError(gtZero(R"({"type":"aroon","period":14})"), "long.left: missing \"output\"");
    expectError(gtZero(R"({"type":"aroon","period":14,"output":"k"})"), "long.left.output: expected up|down|osc");
    expectError(gtZero(R"({"type":"aroon","period":14,"output":"oscillator"})"), "long.left.output: expected up|down|osc");

    // period errors
    expectError(gtZero(R"({"type":"aroon","output":"osc"})"), "long.left: missing \"period\"");
    expectError(gtZero(R"({"type":"aroon","period":1,"output":"osc"})"), "long.left: AroonNode"); // TA-Lib's minimum 2, from the ctor
    expectError(gtZero(R"({"type":"aroon","period":0,"output":"up"})"), "long.left.period: must be in [1, 5000], got 0");
    expectError(gtZero(R"({"type":"stoch","fastk_period":0,"output":"k"})"), "long.left.fastk_period: must be in [1, 5000], got 0");
    expectError(gtZero(R"({"type":"stoch","slowk_period":0,"output":"k"})"), "long.left.slowk_period: must be in [1, 5000], got 0");
    expectError(gtZero(R"({"type":"stoch","slowd_period":6000,"output":"d"})"), "long.left.slowd_period: must be in [1, 5000], got 6000");
    expectError(gtZero(R"({"type":"stoch","fastk_period":"14","output":"k"})"), "long.left.fastk_period: expected an integer");
    expectError(gtZero(R"({"type":"stochrsi","period":1,"output":"k"})"), "long.left: StochRsiNode"); // the RSI needs >= 2, from the ctor
    expectError(gtZero(R"({"type":"stochrsi","fastk_period":0,"output":"k"})"), "long.left.fastk_period: must be in [1, 5000], got 0");
    expectError(gtZero(R"({"type":"stochrsi","fastd_period":14.5,"output":"d"})"), "long.left.fastd_period: expected an integer");

    // unknown keys: stoch reads high/low/close (no source), stochrsi follows TA-Lib's names (no slowk/slowd)
    expectError(gtZero(R"({"type":"stoch","source":{"type":"field","name":"close"},"output":"k"})"), "long.left.source: unknown key");
    expectError(gtZero(R"({"type":"stoch","period":14,"output":"k"})"), "long.left.period: unknown key");
    expectError(gtZero(R"({"type":"stochrsi","slowk_period":3,"output":"k"})"), "long.left.slowk_period: unknown key"); // the OLD schema format
    expectError(gtZero(R"({"type":"stochrsi","slowd_period":3,"output":"d"})"), "long.left.slowd_period: unknown key");
    expectError(gtZero(R"({"type":"aroon","period":14,"source":{"type":"field","name":"close"},"output":"up"})"), "long.left.source: unknown key");
    expectError(gtZero(R"({"type":"aroon","period":14,"fastk_period":3,"output":"up"})"), "long.left.fastk_period: unknown key");
}

// Candles with a real range, a trend, a sine and a varying volume: OBV / AD / MFI move, SAR flips.
std::vector<st::Candle> ohlcvCandles(int n) {
    std::vector<st::Candle> candles;
    for (int k = 0; k < n; ++k) {
        const double close = 100.0 + 0.2 * k + 8.0 * std::sin(k / 6.0);
        const double open = 100.0 + 0.2 * k + 8.0 * std::sin((k - 0.7) / 6.0);
        const double high = std::max(open, close) + 1.5 + 0.5 * std::sin(1.7 * k);
        const double low = std::min(open, close) - 1.5 - 0.5 * std::cos(1.3 * k);
        const double volume = 1000.0 + 300.0 * std::sin(k / 3.7) + 50.0 * (k % 5);
        candles.push_back(st::Candle{1577836800 + static_cast<std::time_t>(k) * 86400, open, high, low, close, volume});
    }
    return candles;
}

// "node > median(node)": true on some bars and false on others, so a swapped or ignored parameter shows. The
// parsed rule must decide exactly like the node built by hand, on every bar.
template <typename MakeNode>
void expectSameAsHandBuiltOhlcv(const std::string &label, const std::string &valueNode, MakeNode make,
                                const std::vector<st::Candle> &candles) {
    std::unique_ptr<st::ValueNode> byHand = make();
    const int lookback = byHand->prepare(candles);
    std::vector<double> defined;
    for (int i = lookback; i < static_cast<int>(candles.size()); ++i) defined.push_back(byHand->eval(candles, i));
    std::sort(defined.begin(), defined.end());
    const double threshold = defined[defined.size() / 2];

    char value[64];
    std::snprintf(value, sizeof value, "%.17g", threshold);
    const std::string rule = R"({"version":1,"long":{"type":"gt","left":)" + valueNode +
                             R"(,"right":{"type":"const","value":)" + value + R"(}}})";
    st::ParsedRule parsed = st::parseRule(rule);
    const st::RuleStrategy strat(std::move(parsed.longRule), nullptr, candles);
    bool same = true;
    int longs = 0;
    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        const bool expected = i >= lookback && byHand->eval(candles, i) > threshold;
        const bool got = strat.next(candles, i) == st::Signal::Long;
        longs += got;
        same = same && expected == got;
    }
    ok(longs > 0 && longs < static_cast<int>(candles.size()) - lookback, label + ": guard, '> median' is true on some bars and false on others");
    ok(same, label + ": parsed rule = node built by hand, on every bar");
}

// Every type the parser builds refuses a key it does not define, whatever its parameters: the check runs in
// checkedTypeOf, before the builder. A type with no row in kAllowedKeys would be refused as unknown instead,
// so this list is also the guard that each type has its row (value types, then condition types).
void testEveryTypeRefusesStrayKey() {
    const std::vector<std::string> valueTypes = {
        "const", "field", "add", "sub", "mul", "div",                                                  // constants, fields, arithmetic
        "sma", "ema", "rsi", "wma", "dema", "tema", "trima", "kama", "linearreg", "stddev", "max",     // periodNodes
        "min", "sum", "roc", "rocp", "mom", "cmo", "trix",
        "macd", "bbands", "stoch", "stochrsi", "aroon",                                                // multiOutputNodes
        "atr", "natr", "adx", "adxr", "cci", "willr", "dx", "mfi", "ultosc", "adosc", "sar", "trange", // leafNodes
        "obv", "ad", "avgprice", "medprice", "typprice", "wclprice"};
    for (const std::string &type : valueTypes) {
        expectError(gtZero(R"({"type":")" + type + R"(","zzz":1})"), "long.left.zzz: unknown key");
    }
    for (const char *type : {"gt", "gte", "lt", "lte", "eq", "neq", "crosses_above", "crosses_below", "between", "rising",
                             "falling", "and", "or", "not"}) {
        expectError(std::string(R"({"version":1,"long":{"type":")") + type + R"(","zzz":1}})", "long.zzz: unknown key");
    }
}

void testCatalogueWave3() {
    const std::vector<st::Candle> candles = ohlcvCandles(300);
    std::printf("\n[11] OHLCV catalogue (wave 3): lookbacks, defaults, parameters, errors\n");

    // no parameter at all
    const std::pair<const char *, int> parameterless[] = {{"trange", 1}, {"obv", 0}, {"ad", 0}, {"avgprice", 0},
                                                          {"medprice", 0}, {"typprice", 0}, {"wclprice", 0}};
    for (const auto &[type, lookback] : parameterless) {
        st::ParsedRule rule = st::parseRule(gtZero(std::string(R"({"type":")") + type + R"("})"));
        ok(rule.longRule->prepare(candles) == lookback, std::string(type) + ": parsed with no parameter, lookback " + std::to_string(lookback));
    }

    // defaults of the schema (3/10, 7/14/28, 0.02/0.2) → lookbacks, then compared BY VALUE with hand-built nodes
    st::ParsedRule adosc = st::parseRule(gtZero(R"({"type":"adosc"})"));
    ok(adosc.longRule->prepare(candles) == 9, "adosc without periods: defaults 3/10, lookback 9");
    st::ParsedRule ultosc = st::parseRule(gtZero(R"({"type":"ultosc"})"));
    ok(ultosc.longRule->prepare(candles) == 28, "ultosc without periods: defaults 7/14/28, lookback 28");
    st::ParsedRule sar = st::parseRule(gtZero(R"({"type":"sar"})"));
    ok(sar.longRule->prepare(candles) == 1, "sar without parameters: lookback 1");
    st::ParsedRule mfi = st::parseRule(gtZero(R"({"type":"mfi","period":14})"));
    ok(mfi.longRule->prepare(candles) == 14, "mfi 14: lookback 14");

    expectSameAsHandBuiltOhlcv("adosc defaults 3/10", R"({"type":"adosc"})", [] { return std::make_unique<st::AdoscNode>(3, 10); }, candles);
    expectSameAsHandBuiltOhlcv("adosc 4/12", R"({"type":"adosc","fast_period":4,"slow_period":12})", [] { return std::make_unique<st::AdoscNode>(4, 12); }, candles);
    expectSameAsHandBuiltOhlcv("adosc fast only (slow default 10)", R"({"type":"adosc","fast_period":5})", [] { return std::make_unique<st::AdoscNode>(5, 10); }, candles);
    expectSameAsHandBuiltOhlcv("adosc slow only (fast default 3)", R"({"type":"adosc","slow_period":20})", [] { return std::make_unique<st::AdoscNode>(3, 20); }, candles);
    expectSameAsHandBuiltOhlcv("ultosc defaults 7/14/28", R"({"type":"ultosc"})", [] { return std::make_unique<st::UltoscNode>(7, 14, 28); }, candles);
    expectSameAsHandBuiltOhlcv("ultosc 5/10/20", R"({"type":"ultosc","period1":5,"period2":10,"period3":20})",
                               [] { return std::make_unique<st::UltoscNode>(5, 10, 20); }, candles);
    expectSameAsHandBuiltOhlcv("ultosc period2 only (7/9/28)", R"({"type":"ultosc","period2":9})", [] { return std::make_unique<st::UltoscNode>(7, 9, 28); }, candles);
    expectSameAsHandBuiltOhlcv("sar defaults 0.02/0.2", R"({"type":"sar"})", [] { return std::make_unique<st::SarNode>(0.02, 0.2); }, candles);
    expectSameAsHandBuiltOhlcv("sar 0.05/0.1", R"({"type":"sar","acceleration":0.05,"maximum":0.1})", [] { return std::make_unique<st::SarNode>(0.05, 0.1); }, candles);
    expectSameAsHandBuiltOhlcv("sar maximum only (acceleration default 0.02)", R"({"type":"sar","maximum":0.5})", [] { return std::make_unique<st::SarNode>(0.02, 0.5); }, candles);
    expectSameAsHandBuiltOhlcv("mfi 14", R"({"type":"mfi","period":14})", [] { return std::make_unique<st::MfiNode>(14); }, candles);
    expectSameAsHandBuiltOhlcv("mfi 5", R"({"type":"mfi","period":5})", [] { return std::make_unique<st::MfiNode>(5); }, candles);
    expectSameAsHandBuiltOhlcv("obv", R"({"type":"obv"})", [] { return std::make_unique<st::ObvNode>(); }, candles);
    expectSameAsHandBuiltOhlcv("ad", R"({"type":"ad"})", [] { return std::make_unique<st::AdNode>(); }, candles);
    expectSameAsHandBuiltOhlcv("trange", R"({"type":"trange"})", [] { return std::make_unique<st::TrangeNode>(); }, candles);

    // a leaf used as the SOURCE of another indicator: lookbacks add up (obv 0 + sma 10 - 1, trange 1 + ema 5 - 1)
    st::ParsedRule onObv = st::parseRule(gtZero(R"({"type":"sma","source":{"type":"obv"},"period":10})"));
    ok(onObv.longRule->prepare(candles) == 9, "sma(10) of obv: lookback 0 + 9");
    st::ParsedRule onTrange = st::parseRule(gtZero(R"({"type":"ema","source":{"type":"trange"},"period":5})"));
    ok(onTrange.longRule->prepare(candles) == 1 + 4, "ema(5) of trange: lookback 1 + 4");

    // refusals: the node's own message, behind the JSON path of the offending node (code 5 → 400 in the backend)
    expectError(gtZero(R"({"type":"sar","acceleration":0.5,"maximum":0.1})"), "long.left: SarNode: acceleration");
    expectError(gtZero(R"({"type":"sar","acceleration":0.5,"maximum":0.1})"), "must be <= maximum");
    expectError(gtZero(R"({"type":"sar","acceleration":0.3})"), "long.left: SarNode: acceleration"); // 0.3 > default maximum 0.2
    expectError(gtZero(R"({"type":"sar","acceleration":0})"), "long.left.acceleration: must be in ]0, 1]");
    expectError(gtZero(R"({"type":"sar","maximum":1.5})"), "long.left.maximum: must be in ]0, 1]");
    expectError(gtZero(R"({"type":"sar","maximum":"0.2"})"), "long.left.maximum: expected a number");
    expectError(gtZero(R"({"type":"ultosc","period1":28,"period2":14,"period3":7})"), "long.left: UltoscNode: periods must be strictly increasing");
    expectError(gtZero(R"({"type":"ultosc","period1":7,"period2":7,"period3":14})"), "long.left: UltoscNode: periods must be strictly increasing");
    expectError(gtZero(R"({"type":"ultosc","period3":10})"), "long.left: UltoscNode: periods must be strictly increasing"); // 7 < 14 < 10 is false
    expectError(gtZero(R"({"type":"ultosc","period1":0})"), "long.left.period1: must be in [1, 5000], got 0");
    expectError(gtZero(R"({"type":"adosc","fast_period":10,"slow_period":3})"), "long.left: AdoscNode: fast_period");
    expectError(gtZero(R"({"type":"adosc","fast_period":5,"slow_period":5})"), "long.left: AdoscNode: fast_period");
    expectError(gtZero(R"({"type":"adosc","fast_period":12})"), "long.left: AdoscNode: fast_period"); // 12 >= default slow 10
    expectError(gtZero(R"({"type":"adosc","fast_period":1,"slow_period":10})"), "long.left: AdoscNode fast_period");
    expectError(gtZero(R"({"type":"adosc","slow_period":0})"), "long.left.slow_period: must be in [1, 5000], got 0");
    expectError(gtZero(R"({"type":"mfi"})"), "long.left: missing \"period\"");
    expectError(gtZero(R"({"type":"mfi","period":1})"), "long.left: MfiNode period");
    expectError(gtZero(R"({"type":"mfi","period":0})"), "long.left.period: must be in [1, 5000], got 0");
    expectError(gtZero(R"({"type":"mfi","period":14.5})"), "long.left.period: expected an integer");

    // unknown keys: each type refuses what does not concern it (schema additionalProperties false)
    expectError(gtZero(R"({"type":"trange","period":14})"), "long.left.period: unknown key");
    expectError(gtZero(R"({"type":"obv","source":{"type":"field","name":"close"}})"), "long.left.source: unknown key");
    expectError(gtZero(R"({"type":"ad","period":3})"), "long.left.period: unknown key");
    expectError(gtZero(R"({"type":"avgprice","period":3})"), "long.left.period: unknown key");
    expectError(gtZero(R"({"type":"wclprice","source":{"type":"field","name":"close"}})"), "long.left.source: unknown key");
    expectError(gtZero(R"({"type":"adosc","period":3})"), "long.left.period: unknown key");
    expectError(gtZero(R"({"type":"mfi","period":14,"source":{"type":"field","name":"close"}})"), "long.left.source: unknown key");
    expectError(gtZero(R"({"type":"sar","period":14})"), "long.left.period: unknown key");
    expectError(gtZero(R"({"type":"ultosc","period":14})"), "long.left.period: unknown key");
    expectError(gtZero(R"({"type":"ultosc","period4":14})"), "long.left.period4: unknown key");

    // an error deep in the tree keeps its full path
    expectError(R"({"version":1,"long":{"type":"and","operands":[
        {"type":"gt","left":{"type":"field","name":"close"},"right":{"type":"const","value":0}},
        {"type":"gt","left":{"type":"sar","acceleration":0.9,"maximum":0.1},"right":{"type":"const","value":0}}]}})",
                "long.operands[1].left: SarNode: acceleration");
}

// rules with obv, mfi, sar and ultosc run end to end, with finite numbers and real trades
void testCatalogueBacktests() {
    std::printf("\n[11b] rules with obv / mfi / sar / ultosc backtest end to end\n");
    const std::vector<st::Candle> candles = ohlcvCandles(400);
    struct Case {
        const char *name;
        const char *json;
    };
    const Case cases[] = {
        {"obv crosses above its sma(20), reverse for short",
         R"({"version":1,
             "long": {"type":"crosses_above","left":{"type":"obv"},"right":{"type":"sma","source":{"type":"obv"},"period":20}},
             "short":{"type":"crosses_below","left":{"type":"obv"},"right":{"type":"sma","source":{"type":"obv"},"period":20}}})"},
        {"mfi(14) oversold / overbought",
         R"({"version":1,
             "long": {"type":"lt","left":{"type":"mfi","period":14},"right":{"type":"const","value":40}},
             "short":{"type":"gt","left":{"type":"mfi","period":14},"right":{"type":"const","value":60}}})"},
        {"close above the parabolic sar, below for short",
         R"({"version":1,
             "long": {"type":"gt","left":{"type":"field","name":"close"},"right":{"type":"sar"}},
             "short":{"type":"lt","left":{"type":"field","name":"close"},"right":{"type":"sar"}}})"},
        {"ultimate oscillator zones with a typical-price filter",
         R"({"version":1,
             "long": {"type":"and","operands":[
                 {"type":"lt","left":{"type":"ultosc"},"right":{"type":"const","value":50}},
                 {"type":"gt","left":{"type":"typprice"},"right":{"type":"sma","source":{"type":"typprice"},"period":10}}]},
             "short":{"type":"gt","left":{"type":"ultosc"},"right":{"type":"const","value":60}}})"},
        {"adosc above zero, ad above its sma",
         R"({"version":1,
             "long": {"type":"and","operands":[
                 {"type":"gt","left":{"type":"adosc"},"right":{"type":"const","value":0}},
                 {"type":"gt","left":{"type":"ad"},"right":{"type":"sma","source":{"type":"ad"},"period":15}}]}})"},
    };
    for (const Case &c : cases) {
        bool ran = false;
        st::Result result{};
        try {
            st::ParsedRule rule = st::parseRule(c.json);
            const st::RuleStrategy strat(std::move(rule.longRule), std::move(rule.shortRule), candles);
            st::Backtest bt;
            result = bt.run(candles, strat, 10000.0, 10.0);
            ran = true;
        } catch (const std::exception &e) {
            std::printf("  %s: %s\n", c.name, e.what());
        }
        std::printf("  %s: %.4f%%  %zu trades\n", c.name, result.metrics.totalReturnPercent, result.trades.size());
        ok(ran && std::isfinite(result.metrics.totalReturnPercent) && std::isfinite(result.metrics.maxDDPercent) &&
               !result.equity.empty() && std::isfinite(result.equity.back()),
           std::string(c.name) + ": parses, backtests, finite return / drawdown / final equity");
        ok(ran && !result.trades.empty(), std::string(c.name) + ": the rule is alive (at least one trade)");
    }
}

// ------------------------------------------------------------------
// [N] schema/period-minimums.json: ONE table, read here (engine side) and by
// backend/test/strategy/rule-validator.spec.ts (schema side). For every period field, with its `neighbour`
// siblings merged in (so an ordering rule never hides the bound):
//   - min-1 and max+1 are refused by the parser (invalid_argument) and by the C ABI (ST_ERR_INVALID_RULE = 5 + message)
//   - min-1 names the minimum in its message ("[min,")
//   - min is accepted by the parser and by the C ABI (ST_OK)
//   - max is accepted by the parser and by the C ABI (a period of 5000 warms up for up to 15 000 bars: TEMA, TRIX)
// ------------------------------------------------------------------

std::string ruleWithPeriod(const nlohmann::json &row, int value) {
    nlohmann::json node = row.at("node");
    if (row.contains("neighbour")) {
        node.update(row.at("neighbour"));
    }
    node[row.at("field").get<std::string>()] = value;
    // `context: condition` = the node is itself the long rule (a trend condition); else a value node inside a `gt`
    const nlohmann::json longRule = row.value("context", "value") == "condition"
                                        ? node
                                        : nlohmann::json{{"type", "gt"}, {"left", node}, {"right", {{"type", "const"}, {"value", 0}}}};
    return nlohmann::json{{"version", 1}, {"long", longRule}}.dump();
}

bool parses(const std::string &ruleJson) {
    try {
        (void)st::parseRule(ruleJson);
        return true;
    } catch (const std::invalid_argument &) {
        return false;
    }
}

std::vector<double> flattenCandles(const std::vector<st::Candle> &candles) {
    std::vector<double> flat;
    for (const st::Candle &c : candles) {
        flat.insert(flat.end(), {static_cast<double>(c.time), c.openPrice, c.highest, c.lowest, c.closePrice, c.volume});
    }
    return flat;
}

// the C ABI on `ruleJson`: returns its code, fills `error`
int runRuleAbi(const std::vector<double> &flat, int n, const std::string &ruleJson, std::string &error) {
    std::vector<double> equity(static_cast<std::size_t>(n)), trades(6 * 1000);
    std::vector<char> message(256, 'X');
    int nTrades = 0;
    double metrics[8] = {};
    const int rc = run_backtest_rule(flat.data(), n, ruleJson.c_str(), equity.data(), trades.data(), 1000, &nTrades,
                                     metrics, 10000.0, 10.0, message.data(), static_cast<int>(message.size()));
    error = std::string(message.data());
    return rc;
}

void testPeriodMinimums() {
    std::printf("\n[N] schema/period-minimums.json: the engine refuses min-1 / max+1 and accepts min / max\n");
    // enough bars for the longest warm-up the table can ask for (TEMA / TRIX at period 5000 = 15 000 bars)
    const std::vector<st::Candle> candles = sineCandles(16000);
    const nlohmann::json table = nlohmann::json::parse(readFile(PERIOD_MINIMUMS_FILE));
    const std::vector<double> flat = flattenCandles(candles);
    const int n = static_cast<int>(candles.size());
    ok(table.at("minimums").size() >= 40, "the table lists every period field (>= 40 rows)");
    for (const nlohmann::json &row : table.at("minimums")) {
        const std::string id = row.at("id").get<std::string>();
        const int min = row.at("min").get<int>();
        const int max = row.at("max").get<int>();

        expectError(ruleWithPeriod(row, min - 1), "[" + std::to_string(min) + ",");
        std::string error;
        const int refusedLow = runRuleAbi(flat, n, ruleWithPeriod(row, min - 1), error);
        ok(refusedLow == ST_ERR_INVALID_RULE && !error.empty(), id + ": min-1 (" + std::to_string(min - 1) + ") -> code 5 + message");

        std::string acceptError;
        const int accepted = runRuleAbi(flat, n, ruleWithPeriod(row, min), acceptError);
        ok(accepted == ST_OK, id + ": min (" + std::to_string(min) + ") -> ST_OK" + (accepted == ST_OK ? "" : " [" + acceptError + "]"));

        ok(!parses(ruleWithPeriod(row, max + 1)), id + ": max+1 (" + std::to_string(max + 1) + ") -> refused by the parser");
        std::string highError;
        const int refusedHigh = runRuleAbi(flat, n, ruleWithPeriod(row, max + 1), highError);
        ok(refusedHigh == ST_ERR_INVALID_RULE && !highError.empty(), id + ": max+1 -> code 5 + message");
        std::string maxError;
        const int acceptedMax = runRuleAbi(flat, n, ruleWithPeriod(row, max), maxError);
        ok(acceptedMax == ST_OK, id + ": max (" + std::to_string(max) + ") -> ST_OK" + (acceptedMax == ST_OK ? "" : " [" + maxError + "]"));
    }
}

int main() {
    const std::vector<st::Candle> candles = sineCandles(400);
    testOracle(candles);
    testExamples(candles);
    testExample06Fires();
    testExamples07To10Sides();
    testExample05Runs(candles);
    testDefaults(candles);
    testErrors();
    testHardening();
    testNanPropagation(candles);
    testPeriodFamily(candles);
    testMultiOutput(candles);
    testMultiOutputWiring(candles);
    testMultiOutputWave2(candles);
    testCatalogueWave3();
    testEveryTypeRefusesStrayKey();
    testCatalogueBacktests();
    testPeriodMinimums();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
