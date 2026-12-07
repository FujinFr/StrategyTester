#pragma once

#include "indicators/talib/talib_hlc_node.hpp"

namespace st
{

    // Commodity channel index on the typical price (h+l+c)/3 (TA_CCI). Lookback = period - 1.
    class CciNode : public TalibHlcNode
    {
    public:
        explicit CciNode(int period)
            : TalibHlcNode("CciNode", period, 2, TA_CCI, TA_CCI_Lookback)
        {
        }
    };
} // namespace st
