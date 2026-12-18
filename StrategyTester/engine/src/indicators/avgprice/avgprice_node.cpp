#include "indicators/avgprice/avgprice_node.hpp"

#include "indicators/talib/talib_series.hpp"

namespace st
{

    int AvgpriceNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareHlcTalib(candles, TA_AVGPRICE_Lookback(), cache_,
                               [](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                  std::vector<double> &output) {
                                   requireTalibSuccess(TA_AVGPRICE(0, columns.last(), columns.opens.data(),
                                                                   columns.highs.data(), columns.lows.data(),
                                                                   columns.closes.data(), &outBegIdx, &outNbElement,
                                                                   output.data()),
                                                       "AVGPRICE");
                               });
    }
} // namespace st
