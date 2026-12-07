#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Double EMA, 2*EMA - EMA(EMA) (TA_DEMA). Lookback = source + 2*(period - 1).
    class DemaNode : public TalibPeriodNode
    {
    public:
        DemaNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("DemaNode", std::move(source), period, 1, TA_DEMA, TA_DEMA_Lookback)
        {
        }
    };
} // namespace st
