#include "ema_node.hpp"

#include "rules/indicators/talib/talib_series.hpp"

namespace st {

    // returns the EMA at the ith candle, as computed by prepare()
    double EmaNode::eval(const std::vector<Candle> &, int i) const
    {
        return this->cache_[i];
    }

    // TA_EMA over the source's series (seeded by an SMA, TA-Lib default);
    // lookback = source + period - 1
    int EmaNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareTalibPeriodNode(*this->source_, candles, period_, TA_EMA, this->cache_);
    }
}
