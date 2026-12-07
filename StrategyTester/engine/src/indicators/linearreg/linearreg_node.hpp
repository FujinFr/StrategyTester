#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Least-squares line over the window, its value at the last bar (TA_LINEARREG). Lookback = source + period - 1.
    class LinearregNode : public TalibPeriodNode
    {
    public:
        LinearregNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("LinearregNode", std::move(source), period, 2, TA_LINEARREG, TA_LINEARREG_Lookback)
        {
        }
    };
} // namespace st
