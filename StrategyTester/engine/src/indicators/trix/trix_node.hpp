#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // 1-bar rate of change (percent) of a triple EMA (TA_TRIX). Lookback = source + 3*(period - 1) + 1.
    class TrixNode : public TalibPeriodNode
    {
    public:
        TrixNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("TrixNode", std::move(source), period, 1, TA_TRIX, TA_TRIX_Lookback)
        {
        }
    };
} // namespace st
