#pragma once

#include "indicators/stoch/stoch_output.hpp"
#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // Slow stochastic oscillator (TA_STOCH, both smoothings are SMA), 0..100. A multi-output
    // indicator stays ONE ValueNode: it keeps only the series named by `output`.
    // A LEAF: it reads high/low/close directly, it has no `source` (see schema v_stoch).
    // Lookback = (fastk - 1) + (slowk - 1) + (slowd - 1), the same for %K and %D.
    class StochNode : public TalibCachedNode
    {
    private:
        int fastK_;
        int slowK_;
        int slowD_;
        StochOutput output_;

    public:
        // throws invalid_argument when a period is outside [1, 100000]
        StochNode(int fastK, int slowK, int slowD, StochOutput output);

        // runs TA_STOCH over high/low/close and keeps the selected output
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
