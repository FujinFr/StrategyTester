#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Rate of change as a ratio, (x - x[-p]) / x[-p] (TA_ROCP). Lookback = source + period.
    class RocpNode : public TalibPeriodNode
    {
    public:
        RocpNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("RocpNode", std::move(source), period, 1, TA_ROCP, TA_ROCP_Lookback)
        {
        }
    };
} // namespace st
