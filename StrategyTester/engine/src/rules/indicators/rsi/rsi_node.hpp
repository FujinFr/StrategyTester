#pragma once

#include "rules/indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Relative strength index, 0..100 (TA_RSI, Wilder smoothing). Lookback = source + period.
    class RsiNode : public TalibPeriodNode
    {
    public:
        RsiNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("RsiNode", std::move(source), period, 2, TA_RSI, TA_RSI_Lookback)
        {
        }
    };
} // namespace st
