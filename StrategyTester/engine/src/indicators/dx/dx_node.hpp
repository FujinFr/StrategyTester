#pragma once

#include "indicators/talib/talib_hlc_node.hpp"

namespace st
{

    // Directional movement index, 0..100, unsmoothed ADX (TA_DX). Lookback = period.
    class DxNode : public TalibHlcNode
    {
    public:
        explicit DxNode(int period)
            : TalibHlcNode("DxNode", period, 2, TA_DX, TA_DX_Lookback)
        {
        }
    };
} // namespace st
