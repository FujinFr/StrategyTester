#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // Average price, (open + high + low + close) / 4 (TA_AVGPRICE). A LEAF, no parameter, lookback 0.
    class AvgpriceNode : public TalibCachedNode
    {
    public:
        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
