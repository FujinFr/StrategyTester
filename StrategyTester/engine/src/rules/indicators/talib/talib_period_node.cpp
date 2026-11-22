#include "rules/indicators/talib/talib_period_node.hpp"

namespace st {

    double TalibPeriodNode::eval(const std::vector<Candle> &, int i) const
    {
        return this->cache_[i];
    }

    int TalibPeriodNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareTalibPeriodNode(*this->source_, candles, period_, fn_, lookbackFn_, this->cache_);
    }
}
