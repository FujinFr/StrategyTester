#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Highest value over the window (TA_MAX). Lookback = source + period - 1.
    class MaxNode : public TalibPeriodNode
    {
    public:
        MaxNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("MaxNode", std::move(source), period, 2, TA_MAX, TA_MAX_Lookback)
        {
        }
    };
} // namespace st
