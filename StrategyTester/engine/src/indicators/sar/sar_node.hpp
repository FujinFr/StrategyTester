#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // Parabolic SAR (TA_SAR): trailing stop in PRICE units, in the trend's direction, flipping on a touch.
    // A LEAF reading high/low. Lookback 1.
    // acceleration > maximum is REFUSED: TA-Lib would lower the acceleration silently (the rule run must be the rule asked).
    class SarNode : public TalibCachedNode
    {
    private:
        double acceleration_;
        double maximum_;

    public:
        // throws invalid_argument when a value is not finite or outside ]0, 1] (schema), or acceleration > maximum
        SarNode(double acceleration, double maximum);

        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
