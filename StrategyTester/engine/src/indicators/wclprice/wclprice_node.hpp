#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // Weighted close, (high + low + 2 * close) / 4 (TA_WCLPRICE). A LEAF, no parameter, lookback 0.
    class WclpriceNode : public TalibCachedNode
    {
    public:
        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
