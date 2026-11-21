#include "sma_node.hpp"

#include "rules/indicators/talib/talib_series.hpp"

namespace st {

    // returns the SMA at the ith candle, as computed by prepare()
    double SmaNode::eval(const std::vector<Candle> &, int i) const
    {
        return this->cache_[i];
    }

    // TA_SMA over the source's series; lookback = source + period - 1
    int SmaNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareTalibPeriodNode(*this->source_, candles, period_, TA_SMA, this->cache_);
    }
}
