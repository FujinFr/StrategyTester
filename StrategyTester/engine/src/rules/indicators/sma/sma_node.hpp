#pragma once

#include "rules/indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Simple moving average (TA_SMA). Lookback = source + period - 1.
    class SmaNode : public TalibPeriodNode
    {
    public:
        SmaNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("SmaNode", std::move(source), period, 1, TA_SMA, TA_SMA_Lookback)
        {
        }
    };
} // namespace st
