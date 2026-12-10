#include "indicators/talib/talib_period_node.hpp"

namespace st {

    int TalibPeriodNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareTalibPeriodNode(*this->source_, candles, period_, fn_, lookbackFn_, this->cache_);
    }
}
