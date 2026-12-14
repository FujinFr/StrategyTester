#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // Chaikin accumulation/distribution line (TA_AD): running sum of the money flow volume
    // ((close-low) - (high-close)) / (high-low) * volume; a flat bar adds nothing. Volume units. Lookback 0.
    class AdNode : public TalibCachedNode
    {
    public:
        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
