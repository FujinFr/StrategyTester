// ÉCHAFAUDAGE — Voie B step 5: JSON rule -> AST.
//
//   JSON text ──parseRule──► { longRule, shortRule } ──RuleStrategy──► backtest
//
// Locks: the SMA 10/30 rule written as JSON gives the Voie A numbers; the
// schema examples parse (or say "not implemented yet"); every malformed input
// throws invalid_argument naming the JSON path; NaN inside a series → Flat.
// Build: make test-parser

#include "core/backtest.hpp"
#include "core/common_types/types.hpp"
#include "rules/parser/rule_parser.hpp"
#include "rules/rule_strategy.hpp"
#include "strategies/sma_crossover/sma_crossover.hpp"

#include <cmath>
#include <cstdio>
#include <ctime>
#include <fstream>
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
                             "04-bollinger-volume.json"}) {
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
    // these use indicators the engine does not compute yet: clear refusal, no crash
    const struct { const char *file; const char *type; } pending[] = {
        {"05-stoch-filtre-volatilite.json", "'stoch' not implemented yet"}};
    for (const auto &p : pending) expectError(readFile(dir + "/" + p.file), p.type);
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
    expectError(R"({"version":1,"long":{"type":"gt","left":{"type":"sar"},"right":{"type":"const","value":1}}})",
                "long.left: type 'sar' not implemented yet");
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

int main() {
    const std::vector<st::Candle> candles = sineCandles(400);
    testOracle(candles);
    testExamples(candles);
    testDefaults(candles);
    testErrors();
    testHardening();
    testNanPropagation(candles);
    testPeriodFamily(candles);
    testMultiOutput(candles);
    testMultiOutputWiring(candles);

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
