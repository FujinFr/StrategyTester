#include "indicators/adosc/adosc_node.hpp"

#include "indicators/talib/talib_series.hpp"
#include <stdexcept>
#include <string>

namespace st
{

    AdoscNode::AdoscNode(int fastPeriod, int slowPeriod)
        : fast_(fastPeriod)
        , slow_(slowPeriod)
    {
        validateTalibPeriod("AdoscNode fast_period", fast_, 2);
        // 3, not 2: fast_period >= 2 and fast_period < slow_period leave no valid pair with slow_period == 2
        validateTalibPeriod("AdoscNode slow_period", slow_, 3);
        if (fast_ >= slow_)
        {
            throw std::invalid_argument("AdoscNode: fast_period (" + std::to_string(fast_) + ") must be < slow_period (" +
                                        std::to_string(slow_) + ")");
        }
    }

    int AdoscNode::prepare(const std::vector<Candle> &candles)
    {
        const std::string what = "ADOSC " + std::to_string(fast_) + "/" + std::to_string(slow_);
        const int ownLookback = checkedTalibLookback(TA_ADOSC_Lookback(fast_, slow_), what);
        return prepareHlcTalib(candles, ownLookback, cache_,
                               [&](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                   std::vector<double> &output) {
                                   requireTalibSuccess(TA_ADOSC(0, columns.last(), columns.highs.data(), columns.lows.data(),
                                                                columns.closes.data(), columns.volumes.data(), fast_, slow_,
                                                                &outBegIdx, &outNbElement, output.data()),
                                                       what);
                               });
    }
} // namespace st
