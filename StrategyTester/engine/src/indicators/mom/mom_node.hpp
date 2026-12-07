#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Momentum, x - x[-p] (TA_MOM). Lookback = source + period.
    class MomNode : public TalibPeriodNode
    {
    public:
        MomNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("MomNode", std::move(source), period, 1, TA_MOM, TA_MOM_Lookback)
        {
        }
    };
} // namespace st
