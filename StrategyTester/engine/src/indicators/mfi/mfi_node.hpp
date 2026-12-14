#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // Money flow index (TA_MFI), 0..100: share of the positive flow (typical price * volume, on bars where the
    // typical price rose) in the total flow of the last `period` bars; 0 when there is no flow at all.
    // A LEAF reading high/low/close/volume. Ratio of flows: scale-free. Lookback = period.
    class MfiNode : public TalibCachedNode
    {
    private:
        int period_;

    public:
        // throws invalid_argument when period is outside [2, 100000]
        explicit MfiNode(int period);

        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
