#pragma once

#include "rules/indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Exponential moving average (TA_EMA, seeded by an SMA). Lookback = source + period - 1.
    class EmaNode : public TalibPeriodNode
    {
    public:
        EmaNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("EmaNode", std::move(source), period, 1, TA_EMA, TA_EMA_Lookback)
        {
        }
    };
} // namespace st
