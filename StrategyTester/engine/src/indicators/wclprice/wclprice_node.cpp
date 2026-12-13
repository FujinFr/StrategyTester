#include "indicators/wclprice/wclprice_node.hpp"

#include "indicators/talib/talib_series.hpp"

namespace st
{

    int WclpriceNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareHlcTalib(candles, TA_WCLPRICE_Lookback(), cache_,
                               [](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                  std::vector<double> &output) {
                                   requireTalibSuccess(TA_WCLPRICE(0, columns.last(), columns.highs.data(),
                                                                   columns.lows.data(), columns.closes.data(),
                                                                   &outBegIdx, &outNbElement, output.data()),
                                                       "WCLPRICE");
                               });
    }
} // namespace st
