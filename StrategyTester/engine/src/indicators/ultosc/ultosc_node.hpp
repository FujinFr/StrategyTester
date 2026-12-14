#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // Ultimate oscillator (TA_ULTOSC), 0..100: weighted mean (4, 2, 1) of the buying pressure / true range
    // ratios over three windows. A LEAF reading high/low/close. Scale-free. Lookback = period3.
    // Periods must be STRICTLY increasing: TA-Lib would sort them silently (the rule run must be the rule asked).
    class UltoscNode : public TalibCachedNode
    {
    private:
        int period1_;
        int period2_;
        int period3_;

    public:
        // throws invalid_argument when a period is outside [1, 100000] or not period1 < period2 < period3
        UltoscNode(int period1, int period2, int period3);

        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
