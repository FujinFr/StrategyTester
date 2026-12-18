#include "indicators/medprice/medprice_node.hpp"

#include "indicators/talib/talib_series.hpp"

namespace st
{

    int MedpriceNode::prepare(const std::vector<Candle> &candles)
    {
        return prepareHlcTalib(candles, TA_MEDPRICE_Lookback(), cache_,
                               [](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                  std::vector<double> &output) {
                                   requireTalibSuccess(TA_MEDPRICE(0, columns.last(), columns.highs.data(),
                                                                   columns.lows.data(), &outBegIdx, &outNbElement,
                                                                   output.data()),
                                                       "MEDPRICE");
                               });
    }
} // namespace st
