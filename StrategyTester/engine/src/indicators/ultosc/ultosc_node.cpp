#include "indicators/ultosc/ultosc_node.hpp"

#include "indicators/talib/talib_series.hpp"
#include <stdexcept>
#include <string>

namespace st
{

    UltoscNode::UltoscNode(int period1, int period2, int period3)
        : period1_(period1)
        , period2_(period2)
        , period3_(period3)
    {
        validateTalibPeriod("UltoscNode period1", period1_, 1);
        // period1 < period2 < period3 leaves no valid triple below 1 < 2 < 3
        validateTalibPeriod("UltoscNode period2", period2_, 2);
        validateTalibPeriod("UltoscNode period3", period3_, 3);
        if (!(period1_ < period2_ && period2_ < period3_))
        {
            throw std::invalid_argument("UltoscNode: periods must be strictly increasing (period1 < period2 < period3), got " +
                                        std::to_string(period1_) + ", " + std::to_string(period2_) + ", " +
                                        std::to_string(period3_));
        }
    }

    int UltoscNode::prepare(const std::vector<Candle> &candles)
    {
        const std::string what = "ULTOSC " + std::to_string(period1_) + "/" + std::to_string(period2_) + "/" + std::to_string(period3_);
        const int ownLookback = checkedTalibLookback(TA_ULTOSC_Lookback(period1_, period2_, period3_), what);
        return prepareHlcTalib(candles, ownLookback, cache_,
                               [&](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                   std::vector<double> &output) {
                                   requireTalibSuccess(TA_ULTOSC(0, columns.last(), columns.highs.data(), columns.lows.data(),
                                                                 columns.closes.data(), period1_, period2_, period3_,
                                                                 &outBegIdx, &outNbElement, output.data()),
                                                       what);
                               });
    }
} // namespace st
