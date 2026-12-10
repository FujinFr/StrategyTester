#pragma once

#include "indicators/stoch/stoch_output.hpp"
#include "indicators/talib/talib_sourced_node.hpp"

#include <memory>
#include <vector>

namespace st
{

    // Stochastic of the RSI (TA_STOCHRSI, %D smoothed by an SMA), 0..100. Unlike STOCH it reads
    // ONE series (the RSI of `source`): no high/low. A multi-output indicator stays ONE ValueNode.
    // Lookback = source + period + (fastk - 1) + (fastd - 1), the same for %K and %D.
    class StochRsiNode : public TalibSourcedNode
    {
    private:
        int period_;
        int fastK_;
        int fastD_;
        StochOutput output_;

    public:
        // throws invalid_argument on a null source, a period < 2 (the RSI's minimum),
        // or a fastk / fastd period outside [1, 100000]
        StochRsiNode(std::unique_ptr<ValueNode> source, int period, int fastK, int fastD, StochOutput output);

        // runs TA_STOCHRSI over the source and keeps the selected output
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
