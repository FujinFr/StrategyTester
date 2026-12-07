#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Lowest value over the window (TA_MIN). Lookback = source + period - 1.
    class MinNode : public TalibPeriodNode
    {
    public:
        MinNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("MinNode", std::move(source), period, 2, TA_MIN, TA_MIN_Lookback)
        {
        }
    };
} // namespace st
