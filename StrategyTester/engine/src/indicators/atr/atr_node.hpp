#pragma once

#include "indicators/talib/talib_hlc_node.hpp"

namespace st
{

    // Average true range (TA_ATR, Wilder smoothing of max(h-l, |h-prevC|, |l-prevC|)).
    // Expressed in price units, so it scales with the price. Lookback = period.
    class AtrNode : public TalibHlcNode
    {
    public:
        explicit AtrNode(int period)
            : TalibHlcNode("AtrNode", period, 1, TA_ATR, TA_ATR_Lookback)
        {
        }
    };
} // namespace st
