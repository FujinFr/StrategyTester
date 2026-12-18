#include "indicators/obv/obv_node.hpp"

#include "indicators/talib/talib_series.hpp"

namespace st
{

    int ObvNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareHlcTalib(candles, TA_OBV_Lookback(), cache_,
                               [](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                  std::vector<double> &output) {
                                   requireTalibSuccess(TA_OBV(0, columns.last(), columns.closes.data(),
                                                              columns.volumes.data(), &outBegIdx, &outNbElement,
                                                              output.data()),
                                                       "OBV");
                               });
    }
} // namespace st
