#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    // Kaufman adaptive moving average, efficiency-ratio smoothing (TA_KAMA). Lookback = source + period.
    class KamaNode : public TalibPeriodNode
    {
    public:
        KamaNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("KamaNode", std::move(source), period, 1, TA_KAMA, TA_KAMA_Lookback)
        {
        }
    };
} // namespace st
