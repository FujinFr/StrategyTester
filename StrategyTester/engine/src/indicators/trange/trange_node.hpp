#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // True range, max(h-l, |h-prevC|, |l-prevC|) (TA_TRANGE). Price units, so it scales with the price.
    // A LEAF: it reads high/low/close directly, no parameter. Lookback 1 (bar 0 has no previous close).
    class TrangeNode : public TalibCachedNode
    {
    public:
        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
