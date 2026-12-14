#include "indicators/mfi/mfi_node.hpp"

#include "indicators/talib/talib_series.hpp"
#include <string>

namespace st
{

    MfiNode::MfiNode(int period)
        : period_(period)
    {
        validateTalibPeriod("MfiNode period", period_, 2);
    }

    int MfiNode::prepare(const std::vector<Candle> &candles)
    {
        const std::string what = "MFI " + std::to_string(period_);
        const int ownLookback = checkedTalibLookback(TA_MFI_Lookback(period_), what);
        return prepareHlcTalib(candles, ownLookback, cache_,
                               [&](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                   std::vector<double> &output) {
                                   requireTalibSuccess(TA_MFI(0, columns.last(), columns.highs.data(), columns.lows.data(),
                                                              columns.closes.data(), columns.volumes.data(), period_,
                                                              &outBegIdx, &outNbElement, output.data()),
                                                       what);
                               });
    }
} // namespace st
