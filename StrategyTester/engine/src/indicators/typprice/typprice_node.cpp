#include "indicators/typprice/typprice_node.hpp"

#include "indicators/talib/talib_series.hpp"

namespace st
{

    int TyppriceNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareHlcTalib(candles, TA_TYPPRICE_Lookback(), cache_,
                               [](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                  std::vector<double> &output) {
                                   requireTalibSuccess(TA_TYPPRICE(0, columns.last(), columns.highs.data(),
                                                                   columns.lows.data(), columns.closes.data(),
                                                                   &outBegIdx, &outNbElement, output.data()),
                                                       "TYPPRICE");
                               });
    }
} // namespace st
