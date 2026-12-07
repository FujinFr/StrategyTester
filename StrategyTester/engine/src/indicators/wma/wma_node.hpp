#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Weighted moving average, linear weights 1..period (TA_WMA). Lookback = source + period - 1.
    class WmaNode : public TalibPeriodNode
    {
    public:
        WmaNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("WmaNode", std::move(source), period, 1, TA_WMA, TA_WMA_Lookback)
        {
        }
    };
} // namespace st
