#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // On-balance volume (TA_OBV): running sum of the volume, added when the close rises, subtracted when it falls.
    // Reads the CLOSE (hard-coded, no `source`: TA-Lib's definition) and the volume. Volume units. Lookback 0.
    class ObvNode : public TalibCachedNode
    {
    public:
        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
