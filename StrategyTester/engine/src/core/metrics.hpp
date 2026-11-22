#pragma once

// poru les types de la def
#include "core/common_types/types.hpp"
// pour les vecteurs de types de la def
#include <vector>

namespace st {

    // fais les metrics (= les resultats) des trades pris par la strategie
    // utilise dans backtest.cpp, pour remplir selon la strategie qi a ete donee
    void makeMetrics(st::Metrics& metrics, const std::vector<double>& equity, const std::vector<st::Candle>& candles, const std::vector<st::Trade> &trades);
}
