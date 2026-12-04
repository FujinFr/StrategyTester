// ÉCHAFAUDAGE — suite d'assertions du moteur (pas du cœur).
//
// Les 3 autres harnais AFFICHENT des chiffres pour lecture humaine et
// renvoient toujours 0 : ils ne peuvent pas échouer. Celui-ci COMPARE à des
// valeurs attendues et renvoie 1 dès qu'une seule est fausse -> exploitable
// par `make test-engine` et par le CI.

#include "engine_api.h"

#include "core/backtest.hpp"
#include "core/metrics.hpp"
#include "strategies/sma_crossover/sma_crossover.hpp"
#include "strategies/strategy.hpp"
#include "core/common_types/types.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <ctime>
#include <string>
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

const char* signalName(st::Signal s) {
    switch (s) {
        case st::Signal::Long:  return "Long";
        case st::Signal::Short: return "Short";
        default:                return "Flat";
    }
}

// Stratégie de test : le signal de chaque barre est imposé, pas calculé.
// Permet d'isoler la boucle de backtest de toute logique d'indicateur.
class ScriptedStrategy : public st::Strategy {
public:
    explicit ScriptedStrategy(std::vector<st::Signal> script) : script(std::move(script)) {}

    st::Signal next(const std::vector<st::Candle>&, int i) const override {
        if (i < 0 || i >= static_cast<int>(script.size())) return st::Signal::Flat;
        return script[static_cast<std::size_t>(i)];
    }

private:
    std::vector<st::Signal> script;
};

// Même série que test_api.cpp, multipliée par `scale`.
// scale doit être une puissance de 2 : la multiplication est alors EXACTE en
// binaire, donc les tests d'invariance d'échelle ne dépendent pas d'un arrondi.
std::vector<st::Candle> sineCandles(int n, double scale) {
    std::vector<st::Candle> candles;
    candles.reserve(static_cast<std::size_t>(n));
    const std::time_t t0 = 1577836800;
    for (int k = 0; k < n; ++k) {
        const double close = 15000.0 * (1.0 + 0.0006 * k + 0.05 * std::sin(k / 12.0)) * scale;
        candles.push_back(st::Candle{
            t0 + static_cast<std::time_t>(k) * 86400,
            close, close, close, close, 1000.0});
    }
    return candles;
}

std::vector<st::Candle> flatCandles(int n, double price) {
    std::vector<st::Candle> candles;
    candles.reserve(static_cast<std::size_t>(n));
    const std::time_t t0 = 1577836800;
    for (int k = 0; k < n; ++k) {
        candles.push_back(st::Candle{
            t0 + static_cast<std::time_t>(k) * 86400,
            price, price, price, price, 1000.0});
    }
    return candles;
}

// Une bougie par prix fourni, open == high == low == close, un jour d'ecart.
std::vector<st::Candle> pricedCandles(const std::vector<double>& prices) {
    std::vector<st::Candle> candles;
    candles.reserve(prices.size());
    const std::time_t t0 = 1577836800;
    for (std::size_t k = 0; k < prices.size(); ++k) {
        const double p = prices[k];
        candles.push_back(st::Candle{
            t0 + static_cast<std::time_t>(k) * 86400, p, p, p, p, 1000.0});
    }
    return candles;
}

// ------------------------------------------------- 2. chauffe (anti-tricherie)
void testWarmup() {
    std::printf("\n== 2. Chauffe : Flat tant que i < slow-1 ==\n");

    const int fast = 10;
    const int slow = 30;
    const auto candles = sineCandles(120, 1.0);

    st::SmaCrossover strat(fast, slow);
    bool allFlat = true;
    int firstNonFlat = -1;

    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        const st::Signal s = strat.next(candles, i);
        if (i < slow - 1 && s != st::Signal::Flat) {
            allFlat = false;
            if (firstNonFlat < 0) firstNonFlat = i;
        }
        if (i >= slow - 1 && s != st::Signal::Flat && firstNonFlat < 0) firstNonFlat = i;
    }

    ok(allFlat, "aucun signal avant la barre slow-1");
    ok(firstNonFlat >= slow - 1,
       "le premier signal non-Flat arrive au plus tot a slow-1");
    std::printf("         (premier signal non-Flat a i=%d, slow-1=%d)\n",
                firstNonFlat, slow - 1);
}

// ------------------------------------------------------- 3. anti-look-ahead
void testNoLookAhead() {
    std::printf("\n== 3. Anti-look-ahead : le futur ne change pas le passe ==\n");

    const int n = 200;
    const int cut = 120; // on ne touche qu'aux bougies >= cut
    const auto candles = sineCandles(n, 1.0);

    std::vector<st::Signal> reference;
    {
        st::SmaCrossover strat(10, 30);
        for (int i = 0; i < n; ++i) reference.push_back(strat.next(candles, i));
    }

    // On defigure completement le futur : si une decision passee bouge,
    // c'est que next() a lu au-dela de i.
    auto tampered = candles;
    for (int i = cut; i < n; ++i) {
        tampered[static_cast<std::size_t>(i)].closePrice *= 3.0;
        tampered[static_cast<std::size_t>(i)].openPrice *= 3.0;
        tampered[static_cast<std::size_t>(i)].highest *= 3.0;
        tampered[static_cast<std::size_t>(i)].lowest *= 3.0;
    }

    std::vector<st::Signal> after;
    {
        st::SmaCrossover strat(10, 30);
        for (int i = 0; i < n; ++i) after.push_back(strat.next(tampered, i));
    }

    int firstDivergence = -1;
    for (int i = 0; i < cut; ++i) {
        if (reference[static_cast<std::size_t>(i)] != after[static_cast<std::size_t>(i)]) {
            firstDivergence = i;
            break;
        }
    }

    ok(firstDivergence < 0,
       "les signaux des barres 0..cut-1 sont inchanges apres alteration du futur");
    if (firstDivergence >= 0) {
        std::printf("         divergence a i=%d : %s -> %s\n", firstDivergence,
                    signalName(reference[static_cast<std::size_t>(firstDivergence)]),
                    signalName(after[static_cast<std::size_t>(firstDivergence)]));
    }
}

// --------------------------------------------------- 4. frais entree ET sortie
void testFeesChargedTwice() {
    std::printf("\n== 4. Frais preleves a l'entree ET a la sortie ==\n");

    // Prix constant a 100 : aucun gain ni perte de marche.
    // Tout ecart d'equity vient donc UNIQUEMENT des frais.
    const auto candles = flatCandles(5, 100.0);
    const double capital = 10000.0;

    // Signal applique a la barre i = next(candles, i-1) : le script ci-dessous
    // ouvre une position Long a la barre 1 et la ferme a la barre 3.
    const std::vector<st::Signal> script = {
        st::Signal::Long, st::Signal::Long, st::Signal::Flat,
        st::Signal::Flat, st::Signal::Flat};
    const ScriptedStrategy strat(script);

    st::Backtest bt;
    const st::Result withoutFee = bt.run(candles, strat, capital, 0.0);
    const st::Result withFee    = bt.run(candles, strat, capital, 10.0); // 10 bps = 0,10 %

    near(withoutFee.equity.back(), 10000.0, 1e-9,
         "sans frais, prix constant : capital inchange");

    ok(withFee.trades.size() == 1, "exactement un aller-retour dans le scenario");

    // notionnel 10 000 x 0,10 % = 10 par passage. Entree + sortie = 20.
    const double notional = 10000.0;
    const double oneFee = notional * (10.0 / 10000.0);
    near(withFee.equity.back(), 10000.0 - 2.0 * oneFee, 1e-9,
         "avec frais : 2 x 10 preleves (et non 1 seul)");
    near(withoutFee.equity.back() - withFee.equity.back(), 2.0 * oneFee, 1e-9,
         "l'ecart vaut exactement DEUX fois les frais");
}

// ------------------------------ 5. independance a l'echelle des prix (crypto)
void testScaleInvariance() {
    std::printf("\n== 5. Metriques independantes de l'echelle des prix ==\n");

    const int n = 400;
    st::Backtest bt;

    st::SmaCrossover stratBig(10, 30);
    const st::Result big = bt.run(sineCandles(n, 1.0), stratBig, 10000.0, 10.0);

    // Prix ~1000x plus faibles (cas crypto). 1/1024 : exact en binaire.
    st::SmaCrossover stratSmall(10, 30);
    const st::Result small = bt.run(sineCandles(n, 1.0 / 1024.0), stratSmall, 10000.0, 10.0);

    const double tol = 1e-9;
    near(small.metrics.numOfTrades,         big.metrics.numOfTrades,         0.0, "meme nombre de trades");
    near(small.metrics.totalReturnPercent,  big.metrics.totalReturnPercent,  tol, "meme totalReturn%");
    near(small.metrics.compoundAnnualGrowthRate, big.metrics.compoundAnnualGrowthRate, tol, "meme CAGR");
    near(small.metrics.sharpe,              big.metrics.sharpe,              tol, "meme Sharpe");
    near(small.metrics.maxDDPercent,        big.metrics.maxDDPercent,        tol, "meme maxDD%");
    near(small.metrics.winRatePercent,      big.metrics.winRatePercent,      tol, "meme winRate%");
    near(small.metrics.profitFactor,        big.metrics.profitFactor,        tol, "meme profitFactor");
}

// ------------------------------------------------- 6. bornes des metriques
void testMetricsSanity() {
    std::printf("\n== 6. Bornes et coherence des metriques ==\n");

    const int n = 400;
    st::SmaCrossover strat(10, 30);
    st::Backtest bt;
    const st::Result r = bt.run(sineCandles(n, 1.0), strat, 10000.0, 10.0);

    ok(std::isfinite(r.metrics.sharpe),        "Sharpe fini (ni NaN ni inf)");
    ok(std::isfinite(r.metrics.maxDDPercent),  "maxDD fini");
    ok(std::isfinite(r.metrics.profitFactor),  "profitFactor fini");

    ok(r.metrics.maxDDPercent >= 0.0 && r.metrics.maxDDPercent <= 100.0,
       "maxDD% dans [0, 100]");
    ok(r.metrics.winRatePercent >= 0.0 && r.metrics.winRatePercent <= 100.0,
       "winRate% dans [0, 100]");
    ok(r.metrics.profitFactor >= 0.0, "profitFactor positif");

    ok(r.equity.size() == static_cast<std::size_t>(n),
       "un point d'equity par bougie");
    ok(r.metrics.numOfTrades == static_cast<double>(r.trades.size()),
       "numOfTrades == taille du vecteur trades");

    const double recomputed =
        (r.equity.back() - r.equity.front()) / r.equity.front() * 100.0;
    near(r.metrics.totalReturnPercent, recomputed, 1e-9,
         "totalReturn% recalcule depuis l'equity");
}

// --------------------------- 7. reutilisation d'un objet strategie (a etat)
void testStrategyReuse() {
    std::printf("\n== 7. Un meme objet strategie relance donne le meme resultat ==\n");

    // SmaCrossover porte des sommes glissantes `mutable`. Ce test verrouille
    // le fait qu'un 2e backtest sur le meme objet ne traine pas l'etat du 1er.
    const auto candles = sineCandles(400, 1.0);
    st::Backtest bt;
    st::SmaCrossover strat(10, 30);

    const st::Result first  = bt.run(candles, strat, 10000.0, 10.0);
    const st::Result second = bt.run(candles, strat, 10000.0, 10.0);

    near(second.metrics.totalReturnPercent, first.metrics.totalReturnPercent, 0.0,
         "totalReturn% identique au 2e passage");
    near(second.metrics.numOfTrades, first.metrics.numOfTrades, 0.0,
         "nombre de trades identique au 2e passage");
    near(second.equity.back(), first.equity.back(), 0.0,
         "equity finale identique au 2e passage");
}

// ------------------------------------------- 8. positions SHORT (signe du P&L)
void testShortSide() {
    std::printf("\n== 8. Positions Short : signe et montant du P&L ==\n");

    // Script : ouvre un Short a la barre 1, le ferme a la barre 3.
    const std::vector<st::Signal> script = {
        st::Signal::Short, st::Signal::Short, st::Signal::Flat,
        st::Signal::Flat, st::Signal::Flat};
    const ScriptedStrategy strat(script);
    st::Backtest bt;

    // (a) le prix BAISSE de 100 a 90 : un short doit GAGNER
    {
        const std::vector<double> prices = {100.0, 100.0, 90.0, 90.0, 90.0};
        const auto candles = pricedCandles(prices);
        const st::Result r = bt.run(candles, strat, 10000.0, 0.0);

        ok(r.trades.size() == 1, "(baisse) un seul trade");
        if (r.trades.size() == 1) {
            near(r.trades[0].side, 2.0, 0.0, "(baisse) side == 2 (Short)");
            near(r.trades[0].resultOfTrade, 1000.0, 1e-9,
                 "(baisse) P&L = +1000 (100 unites vendues, -10 par unite)");
        }
        near(r.equity.back(), 11000.0, 1e-9, "(baisse) equity finale 11000");
        ok(r.metrics.totalReturnPercent > 0.0, "(baisse) rendement positif sur un short");
    }

    // (b) le prix MONTE de 100 a 110 : le meme short doit PERDRE
    {
        const std::vector<double> prices = {100.0, 100.0, 110.0, 110.0, 110.0};
        const auto candles = pricedCandles(prices);
        const st::Result r = bt.run(candles, strat, 10000.0, 0.0);

        if (r.trades.size() == 1) {
            near(r.trades[0].resultOfTrade, -1000.0, 1e-9,
                 "(hausse) P&L = -1000 sur le short");
        }
        near(r.equity.back(), 9000.0, 1e-9, "(hausse) equity finale 9000");
        ok(r.metrics.totalReturnPercent < 0.0, "(hausse) rendement negatif sur un short");
    }

    // (c) frais preleves aux DEUX jambes, chacune sur son propre notionnel
    {
        const std::vector<double> prices = {100.0, 100.0, 90.0, 90.0, 90.0};
        const auto candles = pricedCandles(prices);
        const st::Result r = bt.run(candles, strat, 10000.0, 10.0); // 10 bps

        // entree : 10 000 x 0,10 % = 10   |   sortie : 9 000 x 0,10 % = 9
        near(r.equity.back(), 11000.0 - 10.0 - 9.0, 1e-9,
             "(frais) 10 a l'entree + 9 a la sortie preleves");
    }
}

// ------------------------------------------------------------------ 9. CAGR
/** Candles every `step` seconds, then optionally drop some indices (holes in the history). */
std::vector<st::Candle> spacedCandles(std::size_t n, std::time_t step, const std::vector<std::size_t>& holes = {}) {
    std::vector<st::Candle> candles;
    for (std::size_t k = 0; k < n; ++k) {
        if (std::find(holes.begin(), holes.end(), k) != holes.end()) continue;
        candles.push_back(st::Candle{1577836800 + static_cast<std::time_t>(k) * step, 1.0, 1.0, 1.0, 1.0, 1.0});
    }
    return candles;
}

// Sharpe annualisation follows the candle spacing (decision 02/12/2026: deduced, contract unchanged)
void testPeriodsPerYear() {
    std::printf("\n[periodsPerYear] annualisation deduite de l'ecart median des bougies\n");
    near(st::periodsPerYear(spacedCandles(30, 86400)), 365.0, 1e-12, "bougies daily -> 365");
    near(st::periodsPerYear(spacedCandles(30, 3600)), 8760.0, 1e-9, "bougies 1h -> 8760");
    near(st::periodsPerYear(spacedCandles(30, 4 * 3600)), 2190.0, 1e-9, "bougies 4h -> 2190");
    near(st::periodsPerYear(spacedCandles(30, 86400, {3, 4, 10, 17})), 365.0, 1e-12,
         "daily avec trous dans l'historique -> toujours 365 (mediane)");
    near(st::periodsPerYear(spacedCandles(1, 86400)), 365.0, 0.0, "une seule bougie -> 365 par defaut");
    near(st::periodsPerYear({}), 365.0, 0.0, "aucune bougie -> 365 par defaut");

    // the Sharpe itself uses it: same equity path, hourly candles -> sqrt(8760) and rf / 8760
    st::Metrics daily{}, hourly{};
    const std::vector<double> equity = {100.0, 101.0, 100.5, 102.0, 101.0, 103.0};
    st::makeMetrics(daily, equity, spacedCandles(6, 86400), {});
    st::makeMetrics(hourly, equity, spacedCandles(6, 3600), {});
    double mean = 0.0;
    std::vector<double> r;
    for (std::size_t i = 0; i + 1 < equity.size(); ++i) r.push_back(equity[i + 1] / equity[i] - 1);
    for (double x : r) mean += x;
    mean /= r.size();
    double var = 0.0;
    for (double x : r) var += (x - mean) * (x - mean);
    const double sd = std::sqrt(var / (r.size() - 1));
    near(daily.sharpe, (mean - 0.03 / 365.0) / sd * std::sqrt(365.0), 1e-9, "Sharpe daily = formule a 365");
    near(hourly.sharpe, (mean - 0.03 / 8760.0) / sd * std::sqrt(8760.0), 1e-9, "Sharpe 1h = formule a 8760");
}

void testCagr() {
    std::printf("\n== 9. CAGR : formule et cas degenere ==\n");

    const double oneYear = 365.25 * 24 * 3600;

    // (a) cas analytique : capital x4 en EXACTEMENT 2 ans -> CAGR = sqrt(4)-1 = 1
    {
        const std::time_t t0 = 1577836800;
        std::vector<st::Candle> candles = {
            {t0,                                            100.0, 100.0, 100.0, 100.0, 1000.0},
            {t0 + static_cast<std::time_t>(oneYear),         100.0, 200.0, 100.0, 200.0, 1000.0},
            {t0 + static_cast<std::time_t>(2 * oneYear),     200.0, 400.0, 200.0, 400.0, 1000.0}};

        const ScriptedStrategy strat({st::Signal::Long, st::Signal::Long, st::Signal::Long});
        st::Backtest bt;
        const st::Result r = bt.run(candles, strat, 10000.0, 0.0);

        near(r.equity.front(), 10000.0, 1e-9, "(a) equity initiale 10000");
        near(r.equity.back(),  40000.0, 1e-9, "(a) equity finale 40000 (x4)");
        near(r.metrics.totalReturnPercent, 300.0, 1e-9, "(a) totalReturn% = 300");
        near(r.metrics.compoundAnnualGrowthRate, 1.0, 1e-9,
             "(a) CAGR = 1.0 (soit +100 %/an) sur 2 ans");
    }

    // (b) cas degenere : toutes les bougies au MEME instant -> pas de division par 0
    {
        const std::time_t t0 = 1577836800;
        std::vector<st::Candle> candles;
        const std::vector<double> prices = {100.0, 100.0, 120.0, 120.0, 120.0};
        for (double p : prices) candles.push_back(st::Candle{t0, p, p, p, p, 1000.0});

        const ScriptedStrategy strat({st::Signal::Long, st::Signal::Long, st::Signal::Long,
                                      st::Signal::Long, st::Signal::Long});
        st::Backtest bt;
        const st::Result r = bt.run(candles, strat, 10000.0, 0.0);

        near(r.metrics.compoundAnnualGrowthRate, 0.0, 0.0,
             "(b) duree nulle -> CAGR force a 0");
        ok(std::isfinite(r.metrics.compoundAnnualGrowthRate),
           "(b) CAGR fini (ni inf ni NaN)");
        ok(r.metrics.totalReturnPercent > 0.0,
           "(b) le totalReturn% reste calcule normalement");
    }
}

// ------------------ 10. Frontiere C ABI : codes d'erreur et valeurs non finies
//
// Ces tests appellent run_backtest exactement comme le fera Java/FFM, et
// verifient DEUX choses a chaque fois :
//   - le code de retour attendu ;
//   - qu'AUCUNE metrique non finie (NaN, inf) ne sort dans out_metrics.
// Rappel : NaN n'est egal a rien, pas meme a lui-meme. `if (!valeur)` ne le
// detecte pas (!NaN == false) et signale a tort 0.0 (!0.0 == true).
// std::isfinite est le seul test correct.

struct AbiScenario {
    int n;
    double capital;
    int strategyId;
    int nParams;
    double fast;
    double slow;
    bool desordre; // bougies a rebours -> yearsPassed negatif
};

int runAbi(const AbiScenario& s, double* outMetrics) {
    const int taille = s.n > 0 ? s.n : 1;
    std::vector<double> plat(6 * static_cast<std::size_t>(taille), 0.0);
    for (int k = 0; k < s.n; ++k) {
        const double prix = 100.0 + k;
        const double t = s.desordre ? 1577836800.0 - k * 86400.0
                                    : 1577836800.0 + k * 86400.0;
        const std::size_t b = 6 * static_cast<std::size_t>(k);
        plat[b] = t;
        plat[b + 1] = prix; plat[b + 2] = prix; plat[b + 3] = prix; plat[b + 4] = prix;
        plat[b + 5] = 1000.0;
    }
    double params[2] = {s.fast, s.slow};
    std::vector<double> equity(static_cast<std::size_t>(taille), 0.0);
    std::vector<double> trades(6 * 100, 0.0);
    int nTrades = 0;
    for (int k = 0; k < 8; ++k) outMetrics[k] = 0.0;
    return run_backtest(plat.data(), s.n, s.strategyId, params, s.nParams,
                        equity.data(), trades.data(), 100, &nTrades, outMetrics,
                        s.capital, 10.0);
}

void testCAbi() {
    std::printf("\n== 10. Frontiere C ABI : codes d'erreur et NaN ==\n");

    double m[8];
    char msg[200];

    // --- scenarios VALIDES : ST_OK, et aucune metrique non finie ---
    const struct { const char* nom; AbiScenario s; } valides[] = {
        {"cas nominal (50 bougies)",        {50, 10000.0, 0, 2, 10, 30, false}},
        {"3 bougies",                       { 3, 10000.0, 0, 2,  1,  2, false}},
        {"2 bougies (variance indefinie)",  { 2, 10000.0, 0, 2,  1,  2, false}},
        {"1 bougie",                        { 1, 10000.0, 0, 2,  1,  2, false}},
        {"aucun trade (fast == slow)",      {50, 10000.0, 0, 2, 10, 10, false}},
    };
    for (const auto& v : valides) {
        const int rc = runAbi(v.s, m);
        std::snprintf(msg, sizeof msg, "%s -> ST_OK", v.nom);
        ok(rc == ST_OK, msg);

        bool toutesFinies = true;
        int coupable = -1;
        for (int k = 0; k < 8; ++k) {
            if (!std::isfinite(m[k])) { toutesFinies = false; coupable = k; }
        }
        // rc == ST_OK est exige ici AUSSI : sinon out_metrics reste a zero
        // (runAbi l'initialise) et le test passerait a vide.
        std::snprintf(msg, sizeof msg, "%s -> aucune metrique NaN/inf", v.nom);
        ok(rc == ST_OK && toutesFinies, msg);
        if (!toutesFinies) {
            std::printf("         out_metrics[%d] = %g\n", coupable, m[coupable]);
        }
    }

    // --- scenarios INVALIDES : le bon code, et surtout aucun crash ---
    const struct { const char* nom; AbiScenario s; int attendu; } invalides[] = {
        {"n = 0",                    { 0, 10000.0, 0, 2, 10, 30, false}, ST_ERR_USER_VALUE_INCORRECT},
        {"capital = 0",              {50,     0.0, 0, 2, 10, 30, false}, ST_ERR_USER_VALUE_INCORRECT},
        {"capital negatif",          {50,  -100.0, 0, 2, 10, 30, false}, ST_ERR_USER_VALUE_INCORRECT},
        {"bougies non triees",       {50, 10000.0, 0, 2, 10, 30,  true}, ST_ERR_USER_VALUE_INCORRECT},
        {"fast = 0 (leve une excep)",{50, 10000.0, 0, 2,  0, 30, false}, ST_ERR_USER_VALUE_INCORRECT},
        {"n_params insuffisant",     {50, 10000.0, 0, 0, 10, 30, false}, ST_ERR_USER_VALUE_INCORRECT},
        {"strategy_id inconnu",      {50, 10000.0, 9, 2, 10, 30, false}, ST_ERR_UNKNOWN_STRAT},
    };
    for (const auto& v : invalides) {
        const int rc = runAbi(v.s, m);
        std::snprintf(msg, sizeof msg, "%s -> code %d", v.nom, v.attendu);
        ok(rc == v.attendu, msg);
        if (rc != v.attendu) std::printf("         obtenu : %d\n", rc);
    }

    // Le simple fait d'arriver ici prouve qu'aucune exception n'a traverse
    // extern "C" : un throw non rattrape appellerait std::terminate (SIGABRT).
    ok(true, "aucune exception n'a franchi la frontiere extern \"C\"");
}

// --------------------- 11. Contrat v2 : run_backtest_rule (la regle en JSON)
//
//   meme buffers que run_backtest, mais la strategie est une regle JSON ;
//   tout code != 0 laisse un message (chemin JSON) dans out_error.

struct RuleRun {
    int rc;
    std::vector<double> equity;
    std::vector<double> trades;
    int nTrades;
    double metrics[8];
    std::string error;
};

std::vector<double> sinePlat(int n) {
    std::vector<double> plat(6 * static_cast<std::size_t>(n));
    for (int k = 0; k < n; ++k) {
        const double c = 15000.0 * (1.0 + 0.0006 * k + 0.05 * std::sin(k / 12.0));
        const std::size_t b = 6 * static_cast<std::size_t>(k);
        plat[b] = 1577836800.0 + k * 86400.0;
        plat[b + 1] = c; plat[b + 2] = c; plat[b + 3] = c; plat[b + 4] = c;
        plat[b + 5] = 1000.0;
    }
    return plat;
}

RuleRun runRule(const std::vector<double>& plat, int n, const char* json, int errorCap = 256) {
    RuleRun r{};
    r.equity.assign(static_cast<std::size_t>(n > 0 ? n : 1), 0.0);
    r.trades.assign(6 * 1000, 0.0);
    std::vector<char> err(static_cast<std::size_t>(errorCap > 0 ? errorCap : 1), 'X');
    r.rc = run_backtest_rule(plat.data(), n, json, r.equity.data(), r.trades.data(), 1000, &r.nTrades,
                             r.metrics, 10000.0, 10.0, err.data(), errorCap);
    r.error = errorCap > 0 ? std::string(err.data()) : std::string();
    return r;
}

void testRuleAbi() {
    std::printf("\n== 11. Contrat v2 : run_backtest_rule ==\n");
    const int n = 400;
    const std::vector<double> plat = sinePlat(n);

    // la regle SMA 10/30 en JSON == SmaCrossover(10,30) par run_backtest, buffer par buffer
    const char* sma = R"({"version":1,
      "long": {"type":"gt","left":{"type":"sma","period":10},"right":{"type":"sma","period":30}},
      "short":{"type":"lt","left":{"type":"sma","period":10},"right":{"type":"sma","period":30}}})";
    const RuleRun b = runRule(plat, n, sma);
    ok(b.rc == ST_OK, "regle SMA 10/30 -> ST_OK");
    ok(b.error.empty(), "succes -> out_error vide");

    double params[2] = {10.0, 30.0};
    std::vector<double> eqA(n), trA(6 * 1000);
    int ntA = 0;
    double mA[8] = {0};
    const int rcA = run_backtest(plat.data(), n, 0, params, 2, eqA.data(), trA.data(), 1000, &ntA, mA, 10000.0, 10.0);
    bool sameMetrics = rcA == ST_OK;
    for (int k = 0; k < 8; ++k) sameMetrics = sameMetrics && std::fabs(mA[k] - b.metrics[k]) <= 1e-9 * std::fmax(1.0, std::fabs(mA[k]));
    ok(sameMetrics, "memes 8 metriques que run_backtest (Voie A)");
    ok(ntA == b.nTrades, "meme nombre de trades");
    near(b.equity[n - 1], eqA[n - 1], 1e-9 * eqA[n - 1], "meme capital final");
    std::printf("         Voie A %.6f %% / %d trades   regle %.6f %% / %d trades\n", mA[0], ntA, b.metrics[0], b.nTrades);

    // erreurs : le bon code ET un message utilisable par la boucle de reparation
    const RuleRun bad = runRule(plat, n, R"({"version":1,"long":{"type":"gt","left":{"type":"sma","period":0},"right":{"type":"const","value":1}}})");
    ok(bad.rc == ST_ERR_INVALID_RULE, "periode 0 -> ST_ERR_INVALID_RULE");
    ok(bad.error.find("long.left.period") == 0, "message commence par le chemin JSON");
    std::printf("         out_error = \"%s\"\n", bad.error.c_str());

    ok(runRule(plat, n, "{oops").rc == ST_ERR_INVALID_RULE, "JSON invalide -> ST_ERR_INVALID_RULE");
    ok(runRule(plat, n, R"({"version":1,"long":{"type":"gt","left":{"type":"macd"},"right":{"type":"const","value":1}}})").rc
           == ST_ERR_INVALID_RULE, "indicateur pas encore code -> ST_ERR_INVALID_RULE");
    ok(runRule(plat, n, nullptr).rc == ST_ERR_INVALID_RULE, "rule_json NULL -> ST_ERR_INVALID_RULE, pas de crash");

    // la regle est valide mais demande plus de bougies qu'il n'y en a : mauvais INPUT (1), avec message
    const RuleRun tooLong = runRule(plat, 20, sma);
    ok(tooLong.rc == ST_ERR_USER_VALUE_INCORRECT && !tooLong.error.empty(), "lookback 29 sur 20 bougies -> code 1 + message");
    ok(runRule(plat, 0, sma).rc == ST_ERR_USER_VALUE_INCORRECT, "n = 0 -> code 1");

    // buffer d'erreur trop petit : tronque, toujours termine par \0
    const RuleRun small = runRule(plat, n, "{oops", 8);
    ok(small.rc == ST_ERR_INVALID_RULE && small.error.size() == 7, "error_cap 8 -> 7 caracteres + \\0");
    // out_error NULL : autorise
    std::vector<double> eq(n), tr(6000);
    int nt = 0;
    double m[8];
    ok(run_backtest_rule(plat.data(), n, "{oops", eq.data(), tr.data(), 1000, &nt, m, 10000.0, 10.0, nullptr, 0)
           == ST_ERR_INVALID_RULE, "out_error NULL -> code sans crash");

    // message tronque sans couper un caractere UTF-8 : "é" = 2 octets (0xC3 0xA9)
    const RuleRun utf = runRule(plat, n, R"({"version":1,"long":{"type":"é"}})", 14); // 13 bytes would end between 0xC3 and 0xA9
    std::printf("         tronque (cap 14) = \"%s\"\n", utf.error.c_str());
    bool validUtf8 = true;
    for (std::size_t k = 0; k < utf.error.size(); ++k) {
        const unsigned char c = static_cast<unsigned char>(utf.error[k]);
        if (c == 0xC3) validUtf8 = validUtf8 && k + 1 < utf.error.size();
    }
    ok(utf.rc == ST_ERR_INVALID_RULE && validUtf8, "troncature jamais au milieu d'un caractere UTF-8");

    // pointeurs de sortie nuls : code 1, pas de segfault
    ok(run_backtest_rule(plat.data(), n, sma, nullptr, tr.data(), 1000, &nt, m, 10000.0, 10.0, nullptr, 0)
           == ST_ERR_USER_VALUE_INCORRECT, "out_equity NULL -> code 1, pas de crash");
}

// ------------------- 12. Corrections de l'audit logique (22/11/2026)
void testAuditFixes() {
    std::printf("\n== 12. Audit logique : maxDD, profit factor, frais nets, sortie finale ==\n");
    st::Backtest bt;

    // (a) maxDD rapporte au pic QUI PRECEDE la chute : 100 -> 50 -> 1000 = 50 %, pas 5 %
    {
        st::Metrics m{};
        const std::vector<double> equity = {100.0, 50.0, 1000.0};
        const auto candles = pricedCandles({1.0, 1.0, 1.0});
        st::makeMetrics(m, equity, candles, {});
        near(m.maxDDPercent, 50.0, 1e-12, "(a) maxDD 100 -> 50 -> 1000 = 50 %");
    }

    // (b) aucun trade perdant : PF = 0 (convention), jamais le gain en dollars
    {
        st::Metrics m{};
        const std::vector<double> equity = {100.0, 600.0};
        const auto candles = pricedCandles({1.0, 1.0});
        std::vector<st::Trade> trades(1);
        trades[0].resultOfTrade = 500.0;
        st::makeMetrics(m, equity, candles, trades);
        near(m.profitFactor, 0.0, 0.0, "(b) un seul trade gagnant +500 -> PF 0, pas 500");
    }

    // (b2) a trade at exactly 0 net is NOT a winner: winRate = winners / ALL trades (decision 02/12/2026)
    {
        st::Metrics m{};
        const std::vector<double> equity = {100.0, 101.0, 101.0, 100.0};
        const auto candles = pricedCandles({1.0, 1.0, 1.0, 1.0});
        std::vector<st::Trade> trades(3);
        trades[0].resultOfTrade = 1.0;
        trades[1].resultOfTrade = 0.0;
        trades[2].resultOfTrade = -1.0;
        st::makeMetrics(m, equity, candles, trades);
        near(m.winRatePercent, 100.0 / 3.0, 1e-12, "(b2) +1 / 0 / -1 -> winRate 33,3 % (le trade nul compte)");

        std::vector<st::Trade> onlyFlat(2);
        st::makeMetrics(m, equity, candles, onlyFlat);
        near(m.winRatePercent, 0.0, 0.0, "(b2) que des trades nuls -> winRate 0, jamais NaN");
    }

    // (c) resultat du trade NET de frais : prix constant + 10 bps -> trade perdant de 2 frais
    const std::vector<st::Signal> roundTrip = {
        st::Signal::Long, st::Signal::Long, st::Signal::Flat, st::Signal::Flat, st::Signal::Flat};
    {
        const st::Result r = bt.run(flatCandles(5, 100.0), ScriptedStrategy(roundTrip), 10000.0, 10.0);
        ok(r.trades.size() == 1, "(c) un aller-retour");
        if (r.trades.size() == 1) {
            near(r.trades[0].resultOfTrade, -20.0, 1e-9, "(c) resultOfTrade = -20 (10 a l'entree + 10 a la sortie)");
            near(r.trades[0].feesPaid, 20.0, 1e-9, "(c) feesPaid = 20");
            near(r.equity.back() - 10000.0, r.trades[0].resultOfTrade, 1e-9,
                 "(c) la liste des trades et la courbe d'equity sont coherentes");
        }
        ok(r.metrics.winRatePercent == 0.0, "(c) un trade a +0 brut / -20 net n'est PAS gagnant");
    }

    // (d) position encore ouverte a la fin : le frais de sortie est facture
    {
        const std::vector<st::Signal> stayLong(5, st::Signal::Long);
        const st::Result r = bt.run(flatCandles(5, 100.0), ScriptedStrategy(stayLong), 10000.0, 10.0);
        // 100 unites a 100 : entree 10, sortie fictive sur le meme notionnel 10 000 -> 10
        ok(r.trades.size() == 1, "(d) un trade ouvert puis liquide a la fin");
        if (r.trades.size() == 1) {
            near(r.equity.back() - 10000.0, r.trades[0].resultOfTrade, 1e-9,
                 "(d) equity finale = capital + resultat net (sortie facturee)");
            near(r.trades[0].feesPaid, 20.0, 1e-9, "(d) deux frais payes : 10 a l'entree + 10 a la sortie fictive");
        }
    }
}

// ------------------- 13. Audit securite (22/11/2026) : entrees hostiles a la frontiere C
void testSecurityFixes() {
    std::printf("\n== 13. Audit securite : bougies, params, taille de regle ==\n");
    const int n = 50;
    std::vector<double> eq(n), tr(6 * 100);
    int nt = 0;
    double m[8];
    auto runV1 = [&](std::vector<double> plat, double fast, double slow) {
        double params[2] = {fast, slow};
        return run_backtest(plat.data(), n, 0, params, 2, eq.data(), tr.data(), 100, &nt, m, 10000.0, 10.0);
    };
    const std::vector<double> good = sinePlat(n);
    ok(runV1(good, 10, 30) == ST_OK, "bougies saines -> ST_OK");

    auto withField = [&](int bar, int field, double value) {
        std::vector<double> p = good;
        p[6 * static_cast<std::size_t>(bar) + static_cast<std::size_t>(field)] = value;
        return p;
    };
    const double nan = std::nan("");
    ok(runV1(withField(7, 0, nan), 10, 30) == ST_ERR_USER_VALUE_INCORRECT, "time NaN -> code 1 (pas d'UB time_t)");
    ok(runV1(withField(7, 0, 1e300), 10, 30) == ST_ERR_USER_VALUE_INCORRECT, "time 1e300 (fini mais hors time_t) -> code 1");
    ok(runV1(withField(7, 4, nan), 10, 30) == ST_ERR_USER_VALUE_INCORRECT, "close NaN -> code 1");
    ok(runV1(withField(7, 2, 1.0 / 0.0), 10, 30) == ST_ERR_USER_VALUE_INCORRECT, "high inf -> code 1");
    ok(runV1(withField(7, 1, 0.0), 10, 30) == ST_ERR_USER_VALUE_INCORRECT, "open 0 -> code 1 (division par le prix)");
    ok(runV1(withField(7, 5, -1.0), 10, 30) == ST_ERR_USER_VALUE_INCORRECT, "volume negatif -> code 1");

    ok(runV1(good, 1e300, 30) == ST_ERR_USER_VALUE_INCORRECT, "fast 1e300 -> code 1 (pas d'UB double->int)");
    ok(runV1(good, 10.7, 30) == ST_ERR_USER_VALUE_INCORRECT, "fast 10.7 -> code 1 (plus de troncature muette)");
    ok(runV1(good, nan, 30) == ST_ERR_USER_VALUE_INCORRECT, "fast NaN -> code 1");

    // regle trop grosse / trop de noeuds : refus avant d'allouer n doubles par noeud
    std::string huge(70 * 1024, ' ');
    huge += R"({"version":1,"long":{"type":"gt","left":{"type":"const","value":1},"right":{"type":"const","value":0}}})";
    char err[200];
    ok(run_backtest_rule(good.data(), n, huge.c_str(), eq.data(), tr.data(), 100, &nt, m, 10000.0, 10.0, err, 200)
           == ST_ERR_INVALID_RULE, "regle > 64 Ko -> code 5");
    std::string wide = R"({"version":1,"long":{"type":"and","operands":[)";
    for (int k = 0; k < 16; ++k) {
        wide += (k ? "," : "");
        wide += R"({"type":"and","operands":[)";
        for (int j = 0; j < 16; ++j) wide += std::string(j ? "," : "") + R"({"type":"gt","left":{"type":"sma","period":2},"right":{"type":"const","value":0}})";
        wide += "]}";
    }
    wide += "]}}";
    const int rc = run_backtest_rule(good.data(), n, wide.c_str(), eq.data(), tr.data(), 100, &nt, m, 10000.0, 10.0, err, 200);
    std::printf("         16 x 16 sma -> \"%s\"\n", err);
    ok(rc == ST_ERR_INVALID_RULE && std::string(err).find("more than 256 nodes") != std::string::npos,
       "16 x 16 conditions (> 256 noeuds) -> code 5");
}

} // namespace

int main() {
    std::printf("=== Assertions du moteur ===\n");
    testWarmup();
    testNoLookAhead();
    testFeesChargedTwice();
    testScaleInvariance();
    testMetricsSanity();
    testStrategyReuse();
    testShortSide();
    testCagr();
    testPeriodsPerYear();
    testCAbi();
    testRuleAbi();
    testAuditFixes();
    testSecurityFixes();

    std::printf("\n=== %d verifications, %d echec(s) ===\n", checksRun, checksFailed);
    return checksFailed == 0 ? 0 : 1;
}
