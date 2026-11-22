// ÉCHAFAUDAGE — assertions des nœuds d'AST (Voie B). Pas du cœur.
//
// Même contrat que test_asserts.cpp : on COMPARE à des valeurs attendues et on
// renvoie 1 dès qu'une seule est fausse.
//
// Ce harnais ne teste QUE les nœuds (value_nodes + bool_nodes). Il n'a besoin
// ni du backtest, ni des métriques, ni d'api.cpp.
//
// ┌─ Comment il isole les nœuds composites ────────────────────────────────┐
// │ StubValue / StubBool sont des feuilles pilotées : leurs valeurs barre   │
// │ par barre ET leur lookback sont imposés par le test. Un composite       │
// │ (Arith, Compare, Cross, Between, Trend, AndOr, Not) est donc mesuré     │
// │ seul, sans dépendre d'un vrai indicateur — qui n'existe pas encore.     │
// │ Les stubs comptent aussi leurs appels à prepare() : c'est ce qui        │
// │ attrape un composite qui oublierait de descendre chez un enfant.        │
// └────────────────────────────────────────────────────────────────────────┘
//
// Build :  cmake --build engine/tests/build --target test_rules
//          ./engine/tests/build/test_rules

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

#include <cmath>
#include <cstdio>
#include <memory>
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

void near(double got, double want, double tol, const char* what) {
    ++checksRun;
    if (std::fabs(got - want) <= tol) {
        std::printf("  [ok]   %s  (%.10g)\n", what, got);
    } else {
        ++checksFailed;
        std::printf("  [FAIL] %s  attendu %.10g, obtenu %.10g\n", what, want, got);
    }
}

void eq(int got, int want, const char* what) {
    ++checksRun;
    if (got == want) {
        std::printf("  [ok]   %s  (%d)\n", what, got);
    } else {
        ++checksFailed;
        std::printf("  [FAIL] %s  attendu %d, obtenu %d\n", what, want, got);
    }
}

// ---------------------------------------------------------------------------
// Feuilles pilotées : la valeur renvoyee et le lookback sont imposes par le
// test. prepareCalls, s'il est fourni, compte les appels a prepare().
// ---------------------------------------------------------------------------
class StubValue : public st::ValueNode {
public:
    StubValue(std::vector<double> values, int lookback, int* prepareCalls = nullptr)
        : values_(std::move(values)), lookback_(lookback), prepareCalls_(prepareCalls) {}

    double eval(const std::vector<st::Candle>&, int i) const override { return values_[i]; }

    int prepare(const std::vector<st::Candle>&) override {
        if (prepareCalls_ != nullptr) ++*prepareCalls_;
        return lookback_;
    }

private:
    std::vector<double> values_;
    int lookback_;
    int* prepareCalls_;
};

class StubBool : public st::BoolNode {
public:
    // vector<char> et pas vector<bool> : ce dernier est une specialisation a
    // proxy, dont operator[] ne rend pas une vraie reference.
    StubBool(std::vector<char> values, int lookback, int* prepareCalls = nullptr)
        : values_(std::move(values)), lookback_(lookback), prepareCalls_(prepareCalls) {}

    bool eval(const std::vector<st::Candle>&, int i) const override { return values_[i] != 0; }

    int prepare(const std::vector<st::Candle>&) override {
        if (prepareCalls_ != nullptr) ++*prepareCalls_;
        return lookback_;
    }

private:
    std::vector<char> values_;
    int lookback_;
    int* prepareCalls_;
};

std::unique_ptr<st::ValueNode> stubV(std::vector<double> values, int lookback = 0,
                                     int* calls = nullptr) {
    return std::make_unique<StubValue>(std::move(values), lookback, calls);
}

std::unique_ptr<st::BoolNode> stubB(std::vector<char> values, int lookback = 0,
                                    int* calls = nullptr) {
    return std::make_unique<StubBool>(std::move(values), lookback, calls);
}

std::unique_ptr<st::ValueNode> konst(double v) {
    return std::make_unique<st::ConstNode>(v);
}

// 8 bougies, valeurs distinctes sur chaque champ pour que FieldNode ne puisse
// pas "tomber juste" en lisant le mauvais membre.
std::vector<st::Candle> makeCandles() {
    std::vector<st::Candle> c;
    for (int k = 0; k < 8; ++k) {
        const double base = 100.0 * (k + 1);
        c.push_back(st::Candle{static_cast<std::time_t>(k), base + 1, base + 2, base + 3,
                               base + 4, base + 5});
    }
    return c;
}

// ---------------------------------------------------------------------------
// 1. ConstNode
// ---------------------------------------------------------------------------
void testConstNode() {
    std::printf("\n== 1. ConstNode ==\n");
    const auto candles = makeCandles();

    st::ConstNode n(42.5);
    near(n.eval(candles, 0), 42.5, 1e-12, "renvoie sa valeur a i=0");
    near(n.eval(candles, 7), 42.5, 1e-12, "la meme a i=7 (independante de la barre)");

    st::ConstNode neg(-3.0);
    near(neg.eval(candles, 3), -3.0, 1e-12, "valeur negative");

    eq(n.prepare(candles), 0, "lookback d'une constante = 0");
}

// ---------------------------------------------------------------------------
// 2. FieldNode
// ---------------------------------------------------------------------------
void testFieldNode() {
    std::printf("\n== 2. FieldNode ==\n");
    const auto candles = makeCandles();
    const int i = 2;               // base = 300
    const double base = 300.0;

    near(st::FieldNode(st::Field::Open).eval(candles, i),   base + 1, 1e-12, "Open   -> openPrice");
    near(st::FieldNode(st::Field::High).eval(candles, i),   base + 2, 1e-12, "High   -> highest");
    near(st::FieldNode(st::Field::Low).eval(candles, i),    base + 3, 1e-12, "Low    -> lowest");
    near(st::FieldNode(st::Field::Close).eval(candles, i),  base + 4, 1e-12, "Close  -> closePrice");
    near(st::FieldNode(st::Field::Volume).eval(candles, i), base + 5, 1e-12, "Volume -> volume");

    st::FieldNode close(st::Field::Close);
    near(close.eval(candles, 0), 104.0, 1e-12, "suit bien la barre demandee (i=0)");
    near(close.eval(candles, 7), 804.0, 1e-12, "suit bien la barre demandee (i=7)");

    eq(close.prepare(candles), 0, "lookback d'un champ brut = 0");
}

// ---------------------------------------------------------------------------
// 3. ArithNode — les 4 operations
// ---------------------------------------------------------------------------
void testArithNode() {
    std::printf("\n== 3. ArithNode : add / sub / mul / div ==\n");
    const auto candles = makeCandles();

    near(st::ArithNode(konst(10), konst(4), st::Op::Add).eval(candles, 0), 14.0, 1e-12, "10 + 4");
    near(st::ArithNode(konst(10), konst(4), st::Op::Sub).eval(candles, 0),  6.0, 1e-12, "10 - 4");
    near(st::ArithNode(konst(10), konst(4), st::Op::Mul).eval(candles, 0), 40.0, 1e-12, "10 * 4");
    near(st::ArithNode(konst(10), konst(4), st::Op::Div).eval(candles, 0),  2.5, 1e-12, "10 / 4");

    // Sub et Div ne sont pas commutatifs : verrouille l'ordre gauche/droite.
    near(st::ArithNode(konst(4), konst(10), st::Op::Sub).eval(candles, 0), -6.0, 1e-12,
         "4 - 10 = -6 (l'ordre gauche/droite est respecte)");
    near(st::ArithNode(konst(4), konst(10), st::Op::Div).eval(candles, 0), 0.4, 1e-12,
         "4 / 10 = 0.4 (idem)");

    // Les enfants sont evalues a la barre demandee, pas a une barre fixe.
    st::ArithNode perBar(stubV({1, 2, 3, 4, 5, 6, 7, 8}), stubV({10, 20, 30, 40, 50, 60, 70, 80}),
                         st::Op::Add);
    near(perBar.eval(candles, 0), 11.0, 1e-12, "les deux enfants sont evalues a i=0");
    near(perBar.eval(candles, 5), 66.0, 1e-12, "les deux enfants sont evalues a i=5");
}

// ---------------------------------------------------------------------------
// 4. ArithNode — division invalide (la garde isfinite)
// ---------------------------------------------------------------------------
void testArithDivisionGuard() {
    std::printf("\n== 4. ArithNode : division invalide -> NaN ==\n");
    const auto candles = makeCandles();

    ok(std::isnan(st::ArithNode(konst(10), konst(0), st::Op::Div).eval(candles, 0)),
       "10 / 0 -> NaN");
    ok(std::isnan(st::ArithNode(konst(-10), konst(0), st::Op::Div).eval(candles, 0)),
       "-10 / 0 -> NaN (pas -inf)");
    ok(std::isnan(st::ArithNode(konst(0), konst(0), st::Op::Div).eval(candles, 0)),
       "0 / 0 -> NaN");

    // Le cas que `denominateur == 0` laissait passer : un denormalise donne
    // +inf, et inf > x est VRAI -> une position prise sur un debordement.
    ok(std::isnan(st::ArithNode(konst(10), konst(1e-320), st::Op::Div).eval(candles, 0)),
       "10 / 1e-320 -> NaN (le denormalise est attrape, pas rendu en +inf)");

    // Une division parfaitement normale ne doit surtout pas etre NaN.
    ok(std::isfinite(st::ArithNode(konst(10), konst(2), st::Op::Div).eval(candles, 0)),
       "10 / 2 reste un nombre fini (la garde n'est pas inversee)");
}

// ---------------------------------------------------------------------------
// 5. ArithNode::prepare — max, et les DEUX enfants prepares
// ---------------------------------------------------------------------------
void testArithPrepare() {
    std::printf("\n== 5. ArithNode::prepare ==\n");
    const auto candles = makeCandles();

    int leftCalls = 0;
    int rightCalls = 0;
    st::ArithNode n(stubV({0, 0, 0, 0, 0, 0, 0, 0}, 2, &leftCalls),
                    stubV({0, 0, 0, 0, 0, 0, 0, 0}, 5, &rightCalls), st::Op::Add);

    eq(n.prepare(candles), 5, "lookback = max(2, 5) : les enfants sont en PARALLELE");
    eq(leftCalls, 1, "l'enfant gauche a bien ete prepare");
    eq(rightCalls, 1, "l'enfant droit a bien ete prepare");

    // Le zero d'un enfant ne doit pas dispenser de l'appeler.
    int a = 0;
    int b = 0;
    st::ArithNode withZero(stubV({0, 0, 0, 0, 0, 0, 0, 0}, 0, &a),
                           stubV({0, 0, 0, 0, 0, 0, 0, 0}, 0, &b), st::Op::Mul);
    eq(withZero.prepare(candles), 0, "max(0, 0) = 0");
    eq(a + b, 2, "les deux enfants sont prepares meme quand leur lookback vaut 0");
}

// ---------------------------------------------------------------------------
// 6. CompareNode — les 6 operateurs
// ---------------------------------------------------------------------------
void testCompareNode() {
    std::printf("\n== 6. CompareNode : gt / gte / lt / lte / eq / neq ==\n");
    const auto candles = makeCandles();

    // gauche = 5, droite = 3 / 5 / 7 selon la barre.
    auto left  = [] { return stubV({5, 5, 5, 5, 5, 5, 5, 5}); };
    auto right = [] { return stubV({3, 5, 7, 3, 5, 7, 3, 5}); };
    const int inf3 = 0;   // 5 vs 3
    const int egal = 1;   // 5 vs 5
    const int sup7 = 2;   // 5 vs 7

    st::CompareNode gt(left(), right(), st::CompareOp::Gt);
    ok(gt.eval(candles, inf3)  == true,  "5 >  3");
    ok(gt.eval(candles, egal)  == false, "5 >  5 est faux");
    ok(gt.eval(candles, sup7)  == false, "5 >  7 est faux");

    st::CompareNode gte(left(), right(), st::CompareOp::Gte);
    ok(gte.eval(candles, inf3) == true,  "5 >= 3");
    ok(gte.eval(candles, egal) == true,  "5 >= 5");
    ok(gte.eval(candles, sup7) == false, "5 >= 7 est faux");

    st::CompareNode lt(left(), right(), st::CompareOp::Lt);
    ok(lt.eval(candles, inf3)  == false, "5 <  3 est faux");
    ok(lt.eval(candles, egal)  == false, "5 <  5 est faux");
    ok(lt.eval(candles, sup7)  == true,  "5 <  7");

    st::CompareNode lte(left(), right(), st::CompareOp::Lte);
    ok(lte.eval(candles, inf3) == false, "5 <= 3 est faux");
    ok(lte.eval(candles, egal) == true,  "5 <= 5");
    ok(lte.eval(candles, sup7) == true,  "5 <= 7");

    st::CompareNode eqn(left(), right(), st::CompareOp::Eq);
    ok(eqn.eval(candles, egal) == true,  "5 == 5");
    ok(eqn.eval(candles, inf3) == false, "5 == 3 est faux");

    st::CompareNode neq(left(), right(), st::CompareOp::Neq);
    ok(neq.eval(candles, egal) == false, "5 != 5 est faux");
    ok(neq.eval(candles, inf3) == true,  "5 != 3");
}

// ---------------------------------------------------------------------------
// 7. CompareNode face a un NaN (IEEE 754)
// ---------------------------------------------------------------------------
void testCompareWithNan() {
    std::printf("\n== 7. CompareNode : NaN (consequence du choix de la division) ==\n");
    const auto candles = makeCandles();

    // Le NaN vient d'ou il viendra en vrai : une division invalide.
    auto nanNode = [] {
        return std::make_unique<st::ArithNode>(konst(1), konst(0), st::Op::Div);
    };

    ok(st::CompareNode(nanNode(), konst(5), st::CompareOp::Gt).eval(candles, 0) == false,
       "NaN >  5 est faux");
    ok(st::CompareNode(nanNode(), konst(5), st::CompareOp::Lte).eval(candles, 0) == false,
       "NaN <= 5 est faux AUSSI (les deux contraires sont faux)");
    ok(st::CompareNode(nanNode(), konst(5), st::CompareOp::Eq).eval(candles, 0) == false,
       "NaN == 5 est faux");
    // Decision 22/11/2026 "NaN -> Flat": IEEE says NaN != 5 is TRUE, the node says false.
    ok(st::CompareNode(nanNode(), konst(5), st::CompareOp::Neq).eval(candles, 0) == false,
       "NaN != 5 est FAUX (garde NaN, contre IEEE 754)");
    ok(!st::CompareNode(nanNode(), konst(5), st::CompareOp::Gt).defined(candles, 0),
       "CompareNode(NaN, 5).defined() est faux");
    ok(st::CompareNode(konst(1), konst(5), st::CompareOp::Gt).defined(candles, 0),
       "CompareNode(1, 5).defined() est vrai");

    // not() n'inverse jamais un indefini en vrai (sinon : position fantome sur un doji)
    st::NotNode notGt(std::make_unique<st::CompareNode>(nanNode(), konst(5), st::CompareOp::Gt));
    ok(notGt.eval(candles, 0) == false, "not(NaN > 5) est FAUX");
    ok(!notGt.defined(candles, 0), "not(NaN > 5).defined() est faux");
    st::NotNode notNot(std::make_unique<st::NotNode>(std::make_unique<st::CompareNode>(nanNode(), konst(5), st::CompareOp::Gt)));
    ok(notNot.eval(candles, 0) == false, "not(not(NaN > 5)) est FAUX aussi");

    // and/or : indefini des qu'un operande l'est ; not(or(vrai, NaN)) reste faux (prudent)
    std::vector<std::unique_ptr<st::BoolNode>> ops;
    ops.push_back(std::make_unique<st::CompareNode>(konst(9), konst(5), st::CompareOp::Gt));
    ops.push_back(std::make_unique<st::CompareNode>(nanNode(), konst(5), st::CompareOp::Gt));
    st::NotNode notOr(std::make_unique<st::AndOrNode>(std::move(ops), st::LogicOp::Or));
    ok(notOr.eval(candles, 0) == false, "not(or(9>5, NaN>5)) est FAUX");

    ok(st::BetweenNode(nanNode(), konst(0), konst(9)).eval(candles, 0) == false
       && !st::BetweenNode(nanNode(), konst(0), konst(9)).defined(candles, 0),
       "between(NaN, 0, 9) faux et indefini");
    st::NotNode notBetween(std::make_unique<st::BetweenNode>(nanNode(), konst(0), konst(9)));
    ok(notBetween.eval(candles, 0) == false, "not(between(NaN, ...)) est FAUX");
}

// ---------------------------------------------------------------------------
// 8. CrossNode — vrai UNIQUEMENT sur la barre du croisement
// ---------------------------------------------------------------------------
void testCrossNode() {
    std::printf("\n== 8. CrossNode : croisement sur la seule barre du croisement ==\n");
    const auto candles = makeCandles();

    //   i      0  1  2  3  4  5  6  7
    //   a      1  2  3  4  3  2  2  5
    //   b      3  3  3  3  3  3  2  3
    auto a = [] { return stubV({1, 2, 3, 4, 3, 2, 2, 5}); };
    auto b = [] { return stubV({3, 3, 3, 3, 3, 3, 2, 3}); };

    st::CrossNode above(a(), b(), st::CrossDir::Above);
    ok(above.eval(candles, 1) == false, "i=1 : a passe de 1 a 2, toujours sous b");
    ok(above.eval(candles, 2) == false, "i=2 : a rejoint b (3 == 3) mais ne le depasse pas");
    ok(above.eval(candles, 3) == true,  "i=3 : a[2] <= b[2] et a[3] > b[3] -> CROISEMENT");
    ok(above.eval(candles, 4) == false, "i=4 : a est encore au-dessus, mais ne croise plus");
    ok(above.eval(candles, 7) == true,  "i=7 : a[6] == b[6] puis a[7] > b[7] -> croisement");

    st::CrossNode below(a(), b(), st::CrossDir::Below);
    ok(below.eval(candles, 4) == false, "i=4 : a[4] == b[4], pas encore dessous");
    ok(below.eval(candles, 5) == true,  "i=5 : a[4] >= b[4] et a[5] < b[5] -> CROISEMENT bas");
    ok(below.eval(candles, 3) == false, "i=3 : c'est un croisement haut, pas bas");
    ok(below.eval(candles, 6) == false, "i=6 : a rejoint b sans passer dessous");
}

// ---------------------------------------------------------------------------
// 9. CrossNode::prepare — le +1 qui empeche de lire candles[-1]
// ---------------------------------------------------------------------------
void testCrossPrepare() {
    std::printf("\n== 9. CrossNode::prepare : max(enfants) + 1 ==\n");
    const auto candles = makeCandles();

    int lc = 0;
    int rc = 0;
    st::CrossNode n(stubV({0, 0, 0, 0, 0, 0, 0, 0}, 4, &lc),
                    stubV({0, 0, 0, 0, 0, 0, 0, 0}, 6, &rc), st::CrossDir::Above);
    eq(n.prepare(candles), 7, "max(4, 6) + 1 = 7 : le croisement lit i ET i-1");
    eq(lc, 1, "enfant gauche prepare");
    eq(rc, 1, "enfant droit prepare");

    // Le cas critique : deux feuilles sans chauffe. Sans le +1, le lookback
    // vaudrait 0 et la barre 0 lirait candles[-1].
    st::CrossNode leaves(stubV({1, 2, 3, 4, 5, 6, 7, 8}, 0),
                         stubV({8, 7, 6, 5, 4, 3, 2, 1}, 0), st::CrossDir::Above);
    eq(leaves.prepare(candles), 1, "meme sur deux feuilles a lookback 0, le lookback vaut 1");
}

// ---------------------------------------------------------------------------
// 10. BetweenNode
// ---------------------------------------------------------------------------
void testBetweenNode() {
    std::printf("\n== 10. BetweenNode : inclusif et strict ==\n");
    const auto candles = makeCandles();

    //   i      0   1   2   3   4
    //   v      5  10  15  20  25       bornes : low = 10, high = 20
    auto v = [] { return stubV({5, 10, 15, 20, 25, 0, 0, 0}); };

    st::BetweenNode inc(v(), konst(10), konst(20), true);
    ok(inc.eval(candles, 0) == false, "inclusif : 5 hors bornes");
    ok(inc.eval(candles, 1) == true,  "inclusif : 10 == low est DEDANS");
    ok(inc.eval(candles, 2) == true,  "inclusif : 15 au milieu");
    ok(inc.eval(candles, 3) == true,  "inclusif : 20 == high est DEDANS");
    ok(inc.eval(candles, 4) == false, "inclusif : 25 hors bornes");

    st::BetweenNode strict(v(), konst(10), konst(20), false);
    ok(strict.eval(candles, 1) == false, "strict : 10 == low est DEHORS");
    ok(strict.eval(candles, 2) == true,  "strict : 15 au milieu");
    ok(strict.eval(candles, 3) == false, "strict : 20 == high est DEHORS");

    // Le schema donne "inclusive": default true.
    st::BetweenNode parDefaut(v(), konst(10), konst(20));
    ok(parDefaut.eval(candles, 1) == true, "sans argument, le defaut est inclusif");

    // prepare : max des TROIS enfants, tous prepares.
    int cv = 0;
    int cl = 0;
    int ch = 0;
    st::BetweenNode p(stubV({0, 0, 0, 0, 0, 0, 0, 0}, 3, &cv),
                      stubV({0, 0, 0, 0, 0, 0, 0, 0}, 7, &cl),
                      stubV({0, 0, 0, 0, 0, 0, 0, 0}, 5, &ch), true);
    eq(p.prepare(candles), 7, "lookback = max(3, 7, 5)");
    eq(cv + cl + ch, 3, "les TROIS enfants sont prepares");
}

// ---------------------------------------------------------------------------
// 11. TrendNode
// ---------------------------------------------------------------------------
void testTrendNode() {
    std::printf("\n== 11. TrendNode : rising / falling ==\n");
    const auto candles = makeCandles();

    //   i      0   1   2   3   4   5   6   7
    //   s     10  10  12  11  11  15   9   9
    auto s = [] { return stubV({10, 10, 12, 11, 11, 15, 9, 9}); };

    st::TrendNode rising2(s(), st::TrendDir::Rising, 2);
    ok(rising2.eval(candles, 2) == true,  "rising(N=2) i=2 : 12 > 10");
    ok(rising2.eval(candles, 4) == false, "rising(N=2) i=4 : 11 > 12 est faux");
    ok(rising2.eval(candles, 5) == true,  "rising(N=2) i=5 : 15 > 11");
    ok(rising2.eval(candles, 7) == false, "rising(N=2) i=7 : 9 > 15 est faux");

    st::TrendNode falling2(s(), st::TrendDir::Falling, 2);
    ok(falling2.eval(candles, 4) == true,  "falling(N=2) i=4 : 11 < 12");
    ok(falling2.eval(candles, 2) == false, "falling(N=2) i=2 : 12 < 10 est faux");

    // Comparaison STRICTE (description du schema) : egal n'est ni rising ni falling.
    st::TrendNode rising1(s(), st::TrendDir::Rising, 1);
    st::TrendNode falling1(s(), st::TrendDir::Falling, 1);
    ok(rising1.eval(candles, 1)  == false, "rising(N=1) i=1 : 10 > 10 est faux (strict)");
    ok(falling1.eval(candles, 1) == false, "falling(N=1) i=1 : 10 < 10 est faux (strict)");

    // Defaut du schema : lookback = 1.
    st::TrendNode parDefaut(s(), st::TrendDir::Rising);
    ok(parDefaut.eval(candles, 2) == true, "sans argument, N vaut 1 : 12 > 10");

    // prepare : la source et le recul sont EN SERIE -> somme, pas max.
    int calls = 0;
    st::TrendNode p(stubV({0, 0, 0, 0, 0, 0, 0, 0}, 5, &calls), st::TrendDir::Rising, 3);
    eq(p.prepare(candles), 8, "lookback = source(5) + N(3) : composition en SERIE");
    eq(calls, 1, "la source a bien ete preparee");

    // L'invariant N >= 1 est refuse a la construction (test verrouille par
    // api.cpp:144, qui traduit invalid_argument en ST_ERR_USER_VALUE_INCORRECT).
    bool threw = false;
    try {
        st::TrendNode bad(s(), st::TrendDir::Rising, 0);
        (void)bad.eval(candles, 0);
    } catch (const std::invalid_argument&) {
        threw = true;
    }
    ok(threw, "N = 0 leve std::invalid_argument");

    threw = false;
    try {
        st::TrendNode bad(s(), st::TrendDir::Rising, -5);
        (void)bad.eval(candles, 0);
    } catch (const std::invalid_argument&) {
        threw = true;
    }
    ok(threw, "N = -5 leve std::invalid_argument (pas de lecture du futur)");
}

// ---------------------------------------------------------------------------
// 12. AndOrNode
// ---------------------------------------------------------------------------
void testAndOrNode() {
    std::printf("\n== 12. AndOrNode : ET / OU n-aires ==\n");
    const auto candles = makeCandles();

    //   i        0  1  2  3
    //   x        1  1  0  0
    //   y        1  0  1  0
    auto makeXY = [](st::LogicOp op) {
        std::vector<std::unique_ptr<st::BoolNode>> ops;
        ops.push_back(stubB({1, 1, 0, 0, 0, 0, 0, 0}));
        ops.push_back(stubB({1, 0, 1, 0, 0, 0, 0, 0}));
        return st::AndOrNode(std::move(ops), op);
    };

    st::AndOrNode andNode = makeXY(st::LogicOp::And);
    ok(andNode.eval(candles, 0) == true,  "AND : 1 et 1");
    ok(andNode.eval(candles, 1) == false, "AND : 1 et 0");
    ok(andNode.eval(candles, 2) == false, "AND : 0 et 1");
    ok(andNode.eval(candles, 3) == false, "AND : 0 et 0");

    st::AndOrNode orNode = makeXY(st::LogicOp::Or);
    ok(orNode.eval(candles, 0) == true,  "OR : 1 ou 1");
    ok(orNode.eval(candles, 1) == true,  "OR : 1 ou 0");
    ok(orNode.eval(candles, 2) == true,  "OR : 0 ou 1");
    ok(orNode.eval(candles, 3) == false, "OR : 0 ou 0");

    // n-aire : 3 operandes en un seul noeud, pas d'imbrication.
    {
        std::vector<std::unique_ptr<st::BoolNode>> ops;
        ops.push_back(stubB({1, 1, 1, 1, 1, 1, 1, 1}));
        ops.push_back(stubB({1, 1, 1, 1, 1, 1, 1, 1}));
        ops.push_back(stubB({1, 0, 0, 0, 0, 0, 0, 0}));
        st::AndOrNode three(std::move(ops), st::LogicOp::And);
        ok(three.eval(candles, 0) == true,  "AND a 3 operandes : tous vrais");
        ok(three.eval(candles, 1) == false, "AND a 3 operandes : le dernier est faux");
    }
    {
        std::vector<std::unique_ptr<st::BoolNode>> ops;
        ops.push_back(stubB({0, 0, 0, 0, 0, 0, 0, 0}));
        ops.push_back(stubB({0, 0, 0, 0, 0, 0, 0, 0}));
        ops.push_back(stubB({1, 0, 0, 0, 0, 0, 0, 0}));
        st::AndOrNode three(std::move(ops), st::LogicOp::Or);
        ok(three.eval(candles, 0) == true,  "OR a 3 operandes : le dernier suffit");
        ok(three.eval(candles, 1) == false, "OR a 3 operandes : tous faux");
    }

    // prepare : max sur TOUT le vecteur, et AUCUN court-circuit.
    // C'est le piege : all_of/any_of s'arreteraient au premier operande.
    int c0 = 0;
    int c1 = 0;
    int c2 = 0;
    int c3 = 0;
    std::vector<std::unique_ptr<st::BoolNode>> ops;
    ops.push_back(stubB({0, 0, 0, 0, 0, 0, 0, 0}, 2, &c0));
    ops.push_back(stubB({0, 0, 0, 0, 0, 0, 0, 0}, 9, &c1));
    ops.push_back(stubB({0, 0, 0, 0, 0, 0, 0, 0}, 4, &c2));
    ops.push_back(stubB({0, 0, 0, 0, 0, 0, 0, 0}, 0, &c3));
    st::AndOrNode p(std::move(ops), st::LogicOp::And);

    eq(p.prepare(candles), 9, "lookback = max(2, 9, 4, 0)");
    eq(c0, 1, "operande 0 prepare");
    eq(c1, 1, "operande 1 prepare");
    eq(c2, 1, "operande 2 prepare");
    eq(c3, 1, "operande 3 prepare (lookback 0 ne dispense pas de l'appel)");
}

// ---------------------------------------------------------------------------
// 13. NotNode
// ---------------------------------------------------------------------------
void testNotNode() {
    std::printf("\n== 13. NotNode ==\n");
    const auto candles = makeCandles();

    st::NotNode n(stubB({1, 0, 1, 0, 0, 0, 0, 0}));
    ok(n.eval(candles, 0) == false, "not(vrai) = faux");
    ok(n.eval(candles, 1) == true,  "not(faux) = vrai");
    ok(n.eval(candles, 2) == false, "not(vrai) = faux (barre suivante)");

    // Double negation.
    auto inner = std::make_unique<st::NotNode>(stubB({1, 0, 0, 0, 0, 0, 0, 0}));
    st::NotNode twice(std::move(inner));
    ok(twice.eval(candles, 0) == true,  "not(not(vrai)) = vrai");
    ok(twice.eval(candles, 1) == false, "not(not(faux)) = faux");

    // prepare : transmis tel quel, not n'ajoute aucune barre.
    int calls = 0;
    st::NotNode p(stubB({0, 0, 0, 0, 0, 0, 0, 0}, 6, &calls));
    eq(p.prepare(candles), 6, "lookback inchange (not n'ajoute rien)");
    eq(calls, 1, "l'operande a bien ete prepare");
}

// ---------------------------------------------------------------------------
// 14. Un arbre complet, pour verifier que tout se compose
// ---------------------------------------------------------------------------
void testCompositeTree() {
    std::printf("\n== 14. Arbre composite ==\n");
    const auto candles = makeCandles();

    // Regle :  (close > 300 * 1.02)  ET  NON( rising(close, 1) )
    //
    //            and
    //           /   \
    //         gt     not
    //        /  \      \
    //     close  mul   rising(close, 1)
    //           /   \
    //        300    1.02
    auto seuil = std::make_unique<st::ArithNode>(konst(300), konst(1.02), st::Op::Mul);
    auto sup = std::make_unique<st::CompareNode>(
        std::make_unique<st::FieldNode>(st::Field::Close), std::move(seuil), st::CompareOp::Gt);
    auto pasEnHausse = std::make_unique<st::NotNode>(std::make_unique<st::TrendNode>(
        std::make_unique<st::FieldNode>(st::Field::Close), st::TrendDir::Rising, 1));

    std::vector<std::unique_ptr<st::BoolNode>> ops;
    ops.push_back(std::move(sup));
    ops.push_back(std::move(pasEnHausse));
    st::AndOrNode racine(std::move(ops), st::LogicOp::And);

    // close vaut 104, 204, 304, ... et croit a chaque barre.
    // seuil = 306. close > 306 a partir de i = 3 (404).
    // rising est vrai partout des i = 1 -> not(rising) est faux partout.
    ok(racine.eval(candles, 3) == false, "close > 306 mais close monte -> faux");
    ok(racine.eval(candles, 7) == false, "idem a la derniere barre");

    // Le lookback de la racine : max(gt, not) = max(max(0,0), 0+1) = 1.
    eq(racine.prepare(candles), 1, "lookback de l'arbre = 1 (impose par rising)");
}

// ---------------------------------------------------------------------------
// 15. RuleStrategy : l'AST vu comme une Strategy
// ---------------------------------------------------------------------------
void testRuleStrategySignals() {
    std::printf("\n== 15. RuleStrategy : table de verite long/short ==\n");
    const auto candles = makeCandles();

    //             i :   0  1  2  3
    //         long  :   1  0  1  0
    //         short :   0  1  1  0
    const st::RuleStrategy strat(stubB({1, 0, 1, 0, 0, 0, 0, 0}),
                                 stubB({0, 1, 1, 0, 0, 0, 0, 0}), candles);

    ok(strat.next(candles, 0) == st::Signal::Long, "long seul  -> Long");
    ok(strat.next(candles, 1) == st::Signal::Short, "short seul -> Short");
    ok(strat.next(candles, 2) == st::Signal::Flat, "long ET short -> Flat (schema/README.md:141)");
    ok(strat.next(candles, 3) == st::Signal::Flat, "ni l'un ni l'autre -> Flat");
}

void testRuleStrategyNullShort() {
    std::printf("\n== 16. RuleStrategy : shortRule nul ==\n");
    const auto candles = makeCandles();
    int longCalls = 0;

    // Construire sans shortRule ne doit ni planter (prepare sur nul) ni
    // produire un Short.
    const st::RuleStrategy strat(stubB({1, 0, 1, 0, 1, 0, 1, 0}, 0, &longCalls), nullptr,
                                 candles);

    eq(longCalls, 1, "prepare appele une fois sur longRule");
    bool anyShort = false;
    for (int i = 0; i < 8; ++i) anyShort = anyShort || strat.next(candles, i) == st::Signal::Short;
    ok(!anyShort, "short absent -> jamais de Short");
    ok(strat.next(candles, 0) == st::Signal::Long, "long vrai -> Long");
    ok(strat.next(candles, 1) == st::Signal::Flat, "long faux -> Flat");
}

void testRuleStrategyWarmup() {
    std::printf("\n== 17. RuleStrategy : chauffe = max des deux lookbacks ==\n");
    const auto candles = makeCandles();

    // long toujours vrai (lookback 2), short toujours faux (lookback 5) :
    // la chauffe est imposee par le plus long des deux, meme si c'est short.
    const st::RuleStrategy strat(stubB({1, 1, 1, 1, 1, 1, 1, 1}, 2),
                                 stubB({0, 0, 0, 0, 0, 0, 0, 0}, 5), candles);

    ok(strat.next(candles, 0) == st::Signal::Flat, "i=0 < 5 -> Flat");
    ok(strat.next(candles, 2) == st::Signal::Flat, "i=2 : long pret, mais short non -> Flat");
    ok(strat.next(candles, 4) == st::Signal::Flat, "i=4 = lookback-1 -> Flat");
    ok(strat.next(candles, 5) == st::Signal::Long, "i=5 = lookback -> premier Long");

    // Lookback 0 : la toute premiere barre est deja evaluee.
    const st::RuleStrategy noWarmup(stubB({1, 1, 1, 1, 1, 1, 1, 1}, 0), nullptr, candles);
    ok(noWarmup.next(candles, 0) == st::Signal::Long, "lookback 0 -> Long des i=0");
}

void testRuleStrategyPrepareOnce() {
    std::printf("\n== 18. RuleStrategy : prepare dans le ctor, jamais dans next ==\n");
    const auto candles = makeCandles();
    int longCalls = 0;
    int shortCalls = 0;

    const st::RuleStrategy strat(stubB({1, 0, 1, 0, 1, 0, 1, 0}, 1, &longCalls),
                                 stubB({0, 1, 0, 1, 0, 1, 0, 1}, 1, &shortCalls), candles);
    eq(longCalls, 1, "ctor : prepare une fois sur longRule");
    eq(shortCalls, 1, "ctor : prepare une fois sur shortRule");

    // Deux passes completes : memes signaux (next est const, l'arbre ne
    // bouge pas) et aucun prepare supplementaire.
    bool sameTwice = true;
    for (int i = 0; i < 8; ++i) sameTwice = sameTwice && strat.next(candles, i) == strat.next(candles, i);
    ok(sameTwice, "deux appels a next(i) -> meme signal");
    eq(longCalls + shortCalls, 2, "next n'appelle jamais prepare");
}

} // namespace

int main() {
    std::printf("=== Assertions des noeuds d'AST (Voie B) ===\n");

    testConstNode();
    testFieldNode();
    testArithNode();
    testArithDivisionGuard();
    testArithPrepare();
    testCompareNode();
    testCompareWithNan();
    testCrossNode();
    testCrossPrepare();
    testBetweenNode();
    testTrendNode();
    testAndOrNode();
    testNotNode();
    testCompositeTree();
    testRuleStrategySignals();
    testRuleStrategyNullShort();
    testRuleStrategyWarmup();
    testRuleStrategyPrepareOnce();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
