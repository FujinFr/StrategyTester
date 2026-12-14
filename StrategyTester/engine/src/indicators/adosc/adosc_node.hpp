#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // Chaikin A/D oscillator (TA_ADOSC): EMA(fast) - EMA(slow) of the A/D line, both seeded with its first value.
    // A LEAF reading high/low/close/volume. Volume units. Lookback = slow - 1.
    // fast >= slow is REFUSED: TA-Lib would compute it as given, with the roles reversed (ADOSC(10, 3) = -ADOSC(3, 10)),
    // so the sign would flip silently (the rule run must be the rule asked).
    class AdoscNode : public TalibCachedNode
    {
    private:
        int fast_;
        int slow_;

    public:
        // throws invalid_argument when a period is outside [2, 100000] or fast >= slow
        AdoscNode(int fastPeriod, int slowPeriod);

        // runs the TA-Lib function over the candles' columns and fills the cache
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
