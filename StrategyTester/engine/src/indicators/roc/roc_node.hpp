#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Rate of change in percent, (x - x[-p]) / x[-p] * 100 (TA_ROC). Lookback = source + period.
    class RocNode : public TalibPeriodNode
    {
    public:
        RocNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("RocNode", std::move(source), period, 1, TA_ROC, TA_ROC_Lookback)
        {
        }
    };
} // namespace st
