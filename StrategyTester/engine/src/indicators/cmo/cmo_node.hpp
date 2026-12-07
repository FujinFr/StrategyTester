#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Chande momentum oscillator, -100..100 (TA_CMO). Lookback = source + period.
    class CmoNode : public TalibPeriodNode
    {
    public:
        CmoNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("CmoNode", std::move(source), period, 2, TA_CMO, TA_CMO_Lookback)
        {
        }
    };
} // namespace st
