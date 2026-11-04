#pragma once

#include <memory>
#include <vector>
#include "core/common_types/types.hpp"
#include "strategies/strategy.hpp"

namespace st {
    class Backtest {

        public:
            // run le backtests avce les strategies donnes, les bougies trouvees...
            Result run(const std::vector<Candle>& candles, const Strategy& strat, double initialCapital, double feeBps);
    };
}
