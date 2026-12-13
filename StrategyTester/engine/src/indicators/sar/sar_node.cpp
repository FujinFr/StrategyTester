#include "indicators/sar/sar_node.hpp"

#include "indicators/talib/talib_series.hpp"
#include <stdexcept>
#include <string>

namespace st
{

    SarNode::SarNode(double acceleration, double maximum)
        : acceleration_(acceleration)
        , maximum_(maximum)
    {
        validateTalibPositive("SarNode acceleration", acceleration_, kMaxUnitStep);
        validateTalibPositive("SarNode maximum", maximum_, kMaxUnitStep);
        if (acceleration_ > maximum_)
        {
            throw std::invalid_argument("SarNode: acceleration (" + std::to_string(acceleration_) + ") must be <= maximum (" +
                                        std::to_string(maximum_) + ")");
        }
    }

    int SarNode::prepare(const std::vector<Candle> &candles)
    {
        const int ownLookback = checkedTalibLookback(TA_SAR_Lookback(acceleration_, maximum_), "SAR");
        return prepareHlcTalib(candles, ownLookback, cache_,
                               [&](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                   std::vector<double> &output) {
                                   requireTalibSuccess(TA_SAR(0, columns.last(), columns.highs.data(), columns.lows.data(),
                                                              acceleration_, maximum_, &outBegIdx, &outNbElement,
                                                              output.data()),
                                                       "SAR");
                               });
    }
} // namespace st
