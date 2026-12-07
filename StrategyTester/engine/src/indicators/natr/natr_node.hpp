#pragma once

#include "indicators/talib/talib_hlc_node.hpp"

namespace st
{

    // Normalized ATR, ATR / close * 100 (TA_NATR). Dimensionless, so scale-free. Lookback = period.
    class NatrNode : public TalibHlcNode
    {
    public:
        explicit NatrNode(int period)
            : TalibHlcNode("NatrNode", period, 1, TA_NATR, TA_NATR_Lookback)
        {
        }
    };
} // namespace st
