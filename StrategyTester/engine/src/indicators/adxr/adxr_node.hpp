#pragma once

#include "indicators/talib/talib_hlc_node.hpp"

namespace st
{

    // ADX rating, mean of ADX now and period-1 bars ago (TA_ADXR). Lookback = 3*period - 2.
    class AdxrNode : public TalibHlcNode
    {
    public:
        explicit AdxrNode(int period)
            : TalibHlcNode("AdxrNode", period, 2, TA_ADXR, TA_ADXR_Lookback)
        {
        }
    };
} // namespace st
