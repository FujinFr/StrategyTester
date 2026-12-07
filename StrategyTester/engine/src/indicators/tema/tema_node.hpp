#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Triple EMA, 3*E1 - 3*E2 + E3 (TA_TEMA). Lookback = source + 3*(period - 1).
    class TemaNode : public TalibPeriodNode
    {
    public:
        TemaNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("TemaNode", std::move(source), period, 1, TA_TEMA, TA_TEMA_Lookback)
        {
        }
    };
} // namespace st
