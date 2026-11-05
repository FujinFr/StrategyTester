// ÉCHAFAUDAGE — assertions des garde-fous de la Voie B (session 2). Pas du cœur.
//
// Ces tests sont écrits AVANT le code : ils sont rouges tant que les gardes
// ne sont pas implémentées. Décisions verrouillées (04/11/2026) :
//
//   cas                                   attendu
//   ─────────────────────────────────────────────────────────────────────
//   enfant nul dans un nœud               ctor lève std::invalid_argument
//   AndOrNode avec < 2 operands           ctor lève std::invalid_argument
//   RuleStrategy, longRule nul            ctor lève std::invalid_argument
//   lookback >= candles.size()            ctor lève std::invalid_argument
//   next() sur d'AUTRES bougies           next lève std::logic_error
//                                         (data() ou size() différents)
//
// Séparé de test_rules : avant la garde, RuleStrategy(nullptr, …) appelle
// prepare() sur un pointeur nul → segfault. Ici, ce crash ne casse pas les
// 132 assertions des nœuds. Le cas qui segfaulte est lancé EN DERNIER.
//
// Build :  make test-guards

#include "rules/conditions/between/between_node.hpp"
#include "rules/conditions/compare/compare_node.hpp"
#include "rules/conditions/cross/cross_node.hpp"
#include "rules/conditions/trend/trend_node.hpp"
#include "rules/logic/and_or/and_or_node.hpp"
#include "rules/logic/not/not_node.hpp"
#include "rules/node.hpp"
#include "rules/rule_strategy.hpp"
#include "rules/values/arith/arith_node.hpp"
#include "rules/values/const/const_node.hpp"
#include "rules/values/field/field_node.hpp"
#include "core/common_types/types.hpp"

#include <cstdio>
#include <memory>
#include <string>
#include <stdexcept>
#include <utility>
#include <vector>

namespace {

int checksRun = 0;
int checksFailed = 0;

void ok(bool condition, const char* what) {
    ++checksRun;
    if (condition) {
        std::printf("  [ok]   %s\n", what);
    } else {
        ++checksFailed;
        std::printf("  [FAIL] %s\n", what);
    }
}

// Vrai si f() lève exactement une exception de type E (ou dérivée).
template <typename E, typename F>
bool throwsA(F&& f) {
    try {
        f();
    } catch (const E&) {
        return true;
    } catch (...) {
        return false;
    }
    return false;
}

template <typename F>
bool throwsNothing(F&& f) {
    try {
        f();
    } catch (...) {
        return false;
    }
    return true;
}

class StubBool : public st::BoolNode {
public:
    explicit StubBool(int lookback, bool value = true) : lookback_(lookback), value_(value) {}
    bool eval(const std::vector<st::Candle>&, int) const override { return value_; }
    int prepare(const std::vector<st::Candle>&) override { return lookback_; }

private:
    int lookback_;
    bool value_;
};

std::unique_ptr<st::BoolNode> stubB(int lookback = 0, bool value = true) {
    return std::make_unique<StubBool>(lookback, value);
}

std::unique_ptr<st::ValueNode> konst(double v) { return std::make_unique<st::ConstNode>(v); }

std::vector<st::Candle> makeCandles(int n) {
    std::vector<st::Candle> c;
    for (int k = 0; k < n; ++k) {
        const double base = 100.0 + k;
        c.push_back(st::Candle{static_cast<std::time_t>(k), base, base + 1, base - 1, base, 1000});
    }
    return c;
}

// ---------------------------------------------------------------------------
// 1. Enfants nuls : le C++ est l'autorité, chaque ctor lève.
// ---------------------------------------------------------------------------
void testNullChildren() {
    std::printf("\n== 1. Enfants nuls -> std::invalid_argument ==\n");
    using IA = std::invalid_argument;

    ok(throwsA<IA>([] { st::ArithNode(nullptr, konst(1), st::Op::Add); }), "ArithNode, left nul");
    ok(throwsA<IA>([] { st::ArithNode(konst(1), nullptr, st::Op::Add); }), "ArithNode, right nul");
    ok(throwsA<IA>([] { st::CompareNode(nullptr, konst(1), st::CompareOp::Gt); }), "CompareNode, left nul");
    ok(throwsA<IA>([] { st::CompareNode(konst(1), nullptr, st::CompareOp::Gt); }), "CompareNode, right nul");
    ok(throwsA<IA>([] { st::CrossNode(nullptr, konst(1), st::CrossDir::Above); }), "CrossNode, left nul");
    ok(throwsA<IA>([] { st::CrossNode(konst(1), nullptr, st::CrossDir::Above); }), "CrossNode, right nul");
    ok(throwsA<IA>([] { st::BetweenNode(nullptr, konst(0), konst(1)); }), "BetweenNode, value nul");
    ok(throwsA<IA>([] { st::BetweenNode(konst(0), nullptr, konst(1)); }), "BetweenNode, low nul");
    ok(throwsA<IA>([] { st::BetweenNode(konst(0), konst(0), nullptr); }), "BetweenNode, high nul");
    ok(throwsA<IA>([] { st::TrendNode(nullptr, st::TrendDir::Rising); }), "TrendNode, source nul");
    ok(throwsA<IA>([] { st::NotNode(nullptr); }), "NotNode, operand nul");

    ok(throwsA<IA>([] {
           std::vector<std::unique_ptr<st::BoolNode>> ops;
           ops.push_back(stubB());
           ops.push_back(nullptr);
           st::AndOrNode(std::move(ops), st::LogicOp::And);
       }),
       "AndOrNode, un operand nul parmi 2");

    // Garde-fou du garde-fou : un nœud bien formé ne doit PAS lever.
    ok(throwsNothing([] { st::CompareNode(konst(1), konst(2), st::CompareOp::Gt); }),
       "CompareNode bien forme -> aucune exception");
}

// ---------------------------------------------------------------------------
// 2. AndOrNode : minItems 2, sinon all_of sur vide = Long fantôme.
// ---------------------------------------------------------------------------
void testAndOrArity() {
    std::printf("\n== 2. AndOrNode : < 2 operands -> std::invalid_argument ==\n");
    using IA = std::invalid_argument;

    ok(throwsA<IA>([] { st::AndOrNode({}, st::LogicOp::And); }), "And, 0 operand");
    ok(throwsA<IA>([] { st::AndOrNode({}, st::LogicOp::Or); }), "Or, 0 operand");
    ok(throwsA<IA>([] {
           std::vector<std::unique_ptr<st::BoolNode>> ops;
           ops.push_back(stubB());
           st::AndOrNode(std::move(ops), st::LogicOp::And);
       }),
       "And, 1 operand");
    ok(throwsNothing([] {
           std::vector<std::unique_ptr<st::BoolNode>> ops;
           ops.push_back(stubB());
           ops.push_back(stubB());
           st::AndOrNode(std::move(ops), st::LogicOp::And);
       }),
       "And, 2 operands -> aucune exception");
}

// ---------------------------------------------------------------------------
// 3. Lookback >= nombre de bougies : le ctor lève, message explicite.
// ---------------------------------------------------------------------------
void testLookbackTooLong() {
    std::printf("\n== 3. lookback >= candles.size() -> std::invalid_argument ==\n");
    using IA = std::invalid_argument;
    const auto candles = makeCandles(10);

    ok(throwsA<IA>([&] { st::RuleStrategy(stubB(200), nullptr, candles); }),
       "lookback 200, 10 bougies (le cas SMA(200)/150)");
    ok(throwsA<IA>([&] { st::RuleStrategy(stubB(10), nullptr, candles); }),
       "lookback == size (10/10) : aucune barre decidable -> leve");
    ok(throwsA<IA>([&] { st::RuleStrategy(stubB(0), stubB(10), candles); }),
       "c'est le SHORT qui depasse -> leve aussi");
    ok(throwsNothing([&] { st::RuleStrategy(stubB(9), nullptr, candles); }),
       "lookback == size-1 : 1 barre decidable -> aucune exception");

    // Le message doit aider : il cite au moins le nombre de bougies.
    bool mentionsSize = false;
    try {
        st::RuleStrategy(stubB(200), nullptr, candles);
    } catch (const std::invalid_argument& e) {
        mentionsSize = std::string(e.what()).find("10") != std::string::npos;
    } catch (...) {
    }
    ok(mentionsSize, "le message cite le nombre de bougies (10)");
}

// ---------------------------------------------------------------------------
// 4. RuleStrategy mariée à SES bougies : d'autres bougies -> logic_error.
// ---------------------------------------------------------------------------
void testOtherCandles() {
    std::printf("\n== 4. next() sur d'autres bougies -> std::logic_error ==\n");
    const auto candles = makeCandles(10);
    const st::RuleStrategy strat(stubB(0), nullptr, candles);

    ok(throwsNothing([&] { (void)strat.next(candles, 5); }), "memes bougies -> aucune exception");

    const auto copy = candles;  // memes valeurs, autre buffer : data() differe
    ok(throwsA<std::logic_error>([&] { (void)strat.next(copy, 5); }),
       "copie (meme size, autre data()) -> leve");

    const auto shorter = makeCandles(8);
    ok(throwsA<std::logic_error>([&] { (void)strat.next(shorter, 5); }),
       "autre taille -> leve");
}

// ---------------------------------------------------------------------------
// 5. longRule nul. EN DERNIER : sans la garde, ce cas segfaulte.
// ---------------------------------------------------------------------------
void testNullLongRule() {
    std::printf("\n== 5. RuleStrategy, longRule nul -> std::invalid_argument ==\n");
    std::printf("  (si le programme s'arrete ici sans resume : segfault, garde absente)\n");
    std::fflush(stdout);
    const auto candles = makeCandles(10);

    ok(throwsA<std::invalid_argument>([&] { st::RuleStrategy(nullptr, nullptr, candles); }),
       "long nul, short nul");
    ok(throwsA<std::invalid_argument>([&] { st::RuleStrategy(nullptr, stubB(), candles); }),
       "long nul, short present");
}

} // namespace

int main() {
    std::printf("=== Garde-fous Voie B (session 2) ===\n");

    testNullChildren();
    testAndOrArity();
    testLookbackTooLong();
    testOtherCandles();
    testNullLongRule();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
