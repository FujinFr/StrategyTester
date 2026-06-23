#pragma once

#include <vector>
#include "./types.hpp"
#include "strategies/strategy.hpp"

namespace st {
    class Backtest {

        public:
            // run le backtests avce les strategies donnes, les bougies trouvees...
            Result run(std::vector<Candle>candles, std::vector<Strategy> strat, double initialCapital, double feeBps);
    };
}
