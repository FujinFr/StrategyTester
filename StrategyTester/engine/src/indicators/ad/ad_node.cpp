#include "indicators/ad/ad_node.hpp"

#include "indicators/talib/talib_series.hpp"

namespace st
{

    int AdNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareHlcTalib(candles, TA_AD_Lookback(), cache_,
                               [](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                  std::vector<double> &output) {
                                   requireTalibSuccess(TA_AD(0, columns.last(), columns.highs.data(),
                                                             columns.lows.data(), columns.closes.data(),
                                                             columns.volumes.data(), &outBegIdx, &outNbElement,
                                                             output.data()),
                                                       "AD");
                               });
    }
} // namespace st
