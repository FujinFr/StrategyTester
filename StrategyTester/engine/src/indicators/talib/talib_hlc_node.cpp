#include "indicators/talib/talib_hlc_node.hpp"

namespace st {

    int TalibHlcNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareTalibHlcNode(candles, period_, fn_, lookbackFn_, this->cache_);
    }
}
