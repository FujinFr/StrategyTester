#include "indicators/trange/trange_node.hpp"

#include "indicators/talib/talib_series.hpp"

namespace st
{

    int TrangeNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareHlcTalib(candles, TA_TRANGE_Lookback(), cache_,
                               [](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                  std::vector<double> &output) {
                                   requireTalibSuccess(TA_TRANGE(0, columns.last(), columns.highs.data(),
                                                                 columns.lows.data(), columns.closes.data(),
                                                                 &outBegIdx, &outNbElement, output.data()),
                                                       "TRANGE");
                               });
    }
} // namespace st
