#include "indicators/sar/sar_node.hpp"

#include "indicators/talib/talib_series.hpp"
#include <cmath>
#include <stdexcept>
#include <string>

namespace st
{

    namespace
    {
        // mirror of the schema's exclusiveMinimum 0 / maximum 1
        void validateStep(const char *name, double value)
        {
            if (!std::isfinite(value) || value <= 0.0 || value > 1.0)
            {
                throw std::invalid_argument(std::string("SarNode ") + name + " must be a finite number in ]0, 1]");
            }
        }
    } // namespace

    SarNode::SarNode(double acceleration, double maximum)
        : acceleration_(acceleration)
        , maximum_(maximum)
    {
        validateStep("acceleration", acceleration_);
        validateStep("maximum", maximum_);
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
