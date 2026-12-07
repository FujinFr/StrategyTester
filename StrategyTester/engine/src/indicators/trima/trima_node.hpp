#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Triangular moving average, SMA of an SMA (TA_TRIMA). Lookback = source + period - 1.
    class TrimaNode : public TalibPeriodNode
    {
    public:
        TrimaNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("TrimaNode", std::move(source), period, 1, TA_TRIMA, TA_TRIMA_Lookback)
        {
        }
    };
} // namespace st
