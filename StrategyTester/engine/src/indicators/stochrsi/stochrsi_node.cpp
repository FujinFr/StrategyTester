#include "indicators/stochrsi/stochrsi_node.hpp"

#include "indicators/talib/talib_series.hpp"

#include <string>
#include <utility>

namespace st
{

    StochRsiNode::StochRsiNode(std::unique_ptr<ValueNode> source, int period, int fastK, int fastD, StochOutput output)
        : TalibSourcedNode("StochRsiNode", std::move(source))
        , period_(period)
        , fastK_(fastK)
        , fastD_(fastD)
        , output_(output)
    {
        validateTalibPeriod("StochRsiNode", period_, 2);
        validateTalibPeriod("StochRsiNode fastk_period", fastK_, 1);
        validateTalibPeriod("StochRsiNode fastd_period", fastD_, 1);
    }

    int StochRsiNode::prepare(const std::vector<Candle> &candles)
    {
        const std::string what = "STOCHRSI " + std::to_string(period_) + "/" + std::to_string(fastK_) + "/" + std::to_string(fastD_);
        const int ownLookback = checkedTalibLookback(TA_STOCHRSI_Lookback(period_, fastK_, fastD_, TA_MAType_SMA), what);
        return prepareSourcedTalib(*source_, candles, ownLookback, cache_,
                                   [&](const std::vector<double> &input, int &outBegIdx, int &outNbElement,
                                       std::vector<double> &output) {
                                       std::vector<double> fastK(input.size()), fastD(input.size());
                                       const int last = static_cast<int>(input.size()) - 1;
                                       requireTalibSuccess(TA_STOCHRSI(0, last, input.data(), period_, fastK_, fastD_,
                                                                       TA_MAType_SMA, &outBegIdx, &outNbElement,
                                                                       fastK.data(), fastD.data()),
                                                           what);
                                       output = output_ == StochOutput::K ? std::move(fastK) : std::move(fastD);
                                   });
    }
} // namespace st
