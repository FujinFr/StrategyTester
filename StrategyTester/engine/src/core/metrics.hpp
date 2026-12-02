#pragma once

// poru les types de la def
#include "core/common_types/types.hpp"
// pour les vecteurs de types de la def
#include <vector>

namespace st {

    // fais les metrics (= les resultats) des trades pris par la strategie
    // utilise dans backtest.cpp, pour remplir selon la strategie qi a ete donee
    void makeMetrics(st::Metrics& metrics, const std::vector<double>& equity, const std::vector<st::Candle>& candles, const std::vector<st::Trade> &trades);

    // Periods per year used to annualise the Sharpe, deduced from the candles: 365 days / median gap
    // between consecutive candles (daily -> 365, 1h -> 8760). The median ignores holes in the history.
    // Fewer than 2 candles -> 365 (daily). Keeps the C ABI unchanged (decision 02/12/2026).
    [[nodiscard]] double periodsPerYear(const std::vector<st::Candle>& candles);
}
