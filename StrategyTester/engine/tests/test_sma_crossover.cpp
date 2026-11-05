// ÉCHAFAUDAGE — harnais de test (pas du cœur).
// But : exécuter st::SmaCrossover::next() barre par barre sur des bougies
// synthétiques, et afficher le Signal renvoyé — y compris pendant la chauffe.
//
// On ne touche à AUCUN fichier de logique. On inclut seulement les en-têtes
// du cœur et on appelle l'API publique telle qu'elle existe.

#include "../src/strategies/sma_crossover/sma_crossover.hpp"
#include "../src/core/common_types/types.hpp"

#include <cstdio>
#include <iostream>
#include <string>
#include <vector>

namespace {

const char* signalName(st::Signal s) {
    switch (s) {
        case st::Signal::Flat:  return "Flat";
        case st::Signal::Long:  return "Long";
        case st::Signal::Short: return "Short";
    }
    return "???";
}

// Forme de prix commune aux deux scénarios : on monte puis on redescend,
// pour provoquer un croisement haussier (Long) puis baissier (Short).
// Mêmes facteurs des deux côtés => on vérifie au passage que le signal ne
// dépend PAS de l'échelle des prix (cf. CLAUDE.md : prix faibles possibles).
const std::vector<double> kShape = {
    1.00, 1.01, 1.02, 1.03, 1.05, 1.07,   // montée
    1.06, 1.04, 1.02, 1.00, 0.98, 0.96,   // descente
    0.95, 0.97                            // léger rebond
};

std::vector<st::Candle> makeCandles(double base) {
    std::vector<st::Candle> candles;
    candles.reserve(kShape.size());
    for (std::size_t i = 0; i < kShape.size(); ++i) {
        double close = base * kShape[i];
        st::Candle c{};
        c.time       = static_cast<std::time_t>(i) * 86400; // 1 bougie / jour
        c.openPrice  = close;
        c.highest    = close;
        c.lowest     = close;
        c.closePrice = close;
        c.volume     = 1000.0;
        candles.push_back(c);
    }
    return candles;
}

void runScenario(const std::string& label, double base, int fast, int slow) {
    std::cout << "\n==== Scenario " << label
              << "  (base ~" << base << ", fast=" << fast
              << ", slow=" << slow << ") ====\n";
    std::cout << "  La chauffe doit renvoyer Flat tant que i < slow-1 = "
              << (slow - 1) << "\n";
    std::cout << "  bar |        close | signal\n";
    std::cout << "  ----+--------------+--------\n";

    const std::vector<st::Candle> candles = makeCandles(base);

    // Stratégie à état (fastSum/slowSum en rolling) : on doit appeler next()
    // séquentiellement i = 0,1,2,... sur le MÊME objet, ce que fait la boucle.
    st::SmaCrossover strat(fast, slow);

    for (int i = 0; i < static_cast<int>(candles.size()); ++i) {
        st::Signal s = strat.next(candles, i);
        std::printf("  %3d | %12.4f | %s\n",
                    i, candles[i].closePrice, signalName(s));
    }
}

} // namespace

int main() {
    const int fast = 3;
    const int slow = 5;

    runScenario("(a) prix eleves (Nasdaq-like)", 15000.0, fast, slow);
    runScenario("(b) prix faibles (perp-like)",     20.0, fast, slow);

    return 0;
}
