#pragma once

#include "indicators/talib/talib_hlc_node.hpp"

namespace st
{

    // Williams %R, -100..0 (TA_WILLR). Lookback = period - 1.
    class WillrNode : public TalibHlcNode
    {
    public:
        explicit WillrNode(int period)
            : TalibHlcNode("WillrNode", period, 2, TA_WILLR, TA_WILLR_Lookback)
        {
        }
    };
} // namespace st
