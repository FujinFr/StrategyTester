#include "indicators/aroon/aroon_node.hpp"

#include "indicators/talib/talib_series.hpp"

#include <string>

namespace st
{

    AroonNode::AroonNode(int period, AroonOutput output)
        : period_(period)
        , output_(output)
    {
        validateTalibPeriod("AroonNode", period_, 2);
    }

    int AroonNode::prepare(const std::vector<Candle> &candles)
    {
        const std::string what = "AROON period " + std::to_string(period_);
        const int ownLookback = checkedTalibLookback(TA_AROON_Lookback(period_), what);
        return prepareHlcTalib(candles, ownLookback, cache_,
                               [&](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                   std::vector<double> &output) {
                                   const int last = columns.last();
                                   // TA_AROON fills (down, up), in that order
                                   std::vector<double> down(output.size()), up(output.size());
                                   requireTalibSuccess(TA_AROON(0, last, columns.highs.data(), columns.lows.data(),
                                                                period_, &outBegIdx, &outNbElement, down.data(), up.data()),
                                                       what);
                                   for (int k = 0; k < outNbElement; k++)
                                   {
                                       output[k] = output_ == AroonOutput::Up     ? up[k]
                                                   : output_ == AroonOutput::Down ? down[k]
                                                                                  : up[k] - down[k];
                                   }
                               });
    }
} // namespace st
