// ÉCHAFAUDAGE — harnais de test pour Backtest::run (pas du cœur).
// Génère des bougies synthétiques, lance run() avec un SmaCrossover, et affiche
// le rapport (métriques + trades + bornes de l'equity).

#include "../src/core/backtest.hpp"
#include "../src/strategies/sma_crossover/sma_crossover.hpp"
#include "../src/core/common_types/types.hpp"

#include <cmath>
#include <cstdio>
#include <ctime>
#include <vector>

namespace {

const char* sideName(double side) {
    if (side == 1.0) return "Long";
    if (side == 2.0) return "Short";
    return "Flat";
}

// Tendance haussière douce + oscillations → croisements de SMA → plusieurs trades.
// Étalé sur ~400 jours pour que yearsPassed soit > 0 (CAGR exploitable).
std::vector<st::Candle> makeCandles(int n, double base) {
    std::vector<st::Candle> candles;
    candles.reserve(n);
    // base epoch : 1er janvier 2020 (UTC approx) pour avoir des années propres
    std::time_t t0 = 1577836800;
    for (int i = 0; i < n; ++i) {
        double close = base * (1.0 + 0.0006 * i + 0.05 * std::sin(i / 12.0));
        st::Candle c{};
        c.time       = t0 + static_cast<std::time_t>(i) * 86400;
        c.openPrice  = close;
        c.highest    = close;
        c.lowest     = close;
        c.closePrice = close;
        c.volume     = 1000.0;
        candles.push_back(c);
    }
    return candles;
}

} // namespace

int main() {
    const std::vector<st::Candle> candles = makeCandles(400, 15000.0);

    st::SmaCrossover strat(10, 30);
    st::Backtest bt;

    st::Result res = bt.run(candles, strat, /*initialCapital*/ 10000.0, /*feeBps*/ 10.0);

    const st::Metrics& m = res.metrics;
    std::printf("==== Rapport backtest (SMA 10/30, capital 10000, fee 10bps, 400 jours) ====\n");
    std::printf("  totalReturn %%   : %12.4f\n", m.totalReturnPercent);
    std::printf("  CAGR %%          : %12.4f\n", m.compoundAnnualGrowthRate * 100.0);
    std::printf("  Sharpe          : %12.4f\n", m.sharpe);
    std::printf("  maxDD %%         : %12.4f\n", m.maxDDPercent);
    std::printf("  winRate %%       : %12.4f\n", m.winRatePercent);
    std::printf("  profitFactor    : %12.4f\n", m.profitFactor);
    std::printf("  numOfTrades     : %12.0f\n", m.numOfTrades);

    std::printf("\n  equity[0]=%.2f  equity[last]=%.2f  (taille=%zu, candles=%zu)\n",
                res.equity.front(), res.equity.back(), res.equity.size(), candles.size());

    std::printf("\n  %zu trades. Les 8 premiers :\n", res.trades.size());
    std::printf("  side  | entryPrice |  exitPrice | resultOfTrade\n");
    std::printf("  ------+------------+------------+--------------\n");
    int shown = 0;
    for (const st::Trade& t : res.trades) {
        std::printf("  %-5s | %10.2f | %10.2f | %12.2f\n",
                    sideName(t.side), t.entryPrice, t.exitPrice, t.resultOfTrade);
        if (++shown == 8) break;
    }

    return 0;
}
