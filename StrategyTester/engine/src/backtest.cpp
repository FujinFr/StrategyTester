#include "./backtest.hpp"
#include "strategies/strategy.hpp"

st::Result st::Backtest::run(std::vector<Candle>candles,
        std::vector<Strategy> strat, double initialCapital, double feeBps) {

    feeBps = feeBps / 10000;

    double cash = 0.0;

    for (const Strategy& strategy : strat) {
        // calcul de l'evolution pour chaque strategie choisie
    }
}

