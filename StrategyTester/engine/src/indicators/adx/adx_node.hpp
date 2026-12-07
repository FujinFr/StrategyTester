#pragma once

#include "indicators/talib/talib_hlc_node.hpp"

namespace st
{

    // Average directional index, 0..100, trend strength (TA_ADX). Lookback = 2*period - 1.
    class AdxNode : public TalibHlcNode
    {
    public:
        explicit AdxNode(int period)
            : TalibHlcNode("AdxNode", period, 2, TA_ADX, TA_ADX_Lookback)
        {
        }
    };
} // namespace st
