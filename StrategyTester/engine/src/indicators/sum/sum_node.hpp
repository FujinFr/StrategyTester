#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Sum over the window (TA_SUM). Lookback = source + period - 1.
    class SumNode : public TalibPeriodNode
    {
    public:
        SumNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("SumNode", std::move(source), period, 2, TA_SUM, TA_SUM_Lookback)
        {
        }
    };
} // namespace st
