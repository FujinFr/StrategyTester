#include "indicators/talib/talib_hlc_node.hpp"

namespace st {

    double TalibHlcNode::eval(const std::vector<Candle> &, int i) const
    {
        return this->cache_[i];
    }

    int TalibHlcNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareTalibHlcNode(candles, period_, fn_, lookbackFn_, this->cache_);
    }
}
