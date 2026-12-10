#include "indicators/bbands/bbands_node.hpp"

#include "indicators/talib/talib_series.hpp"

#include <string>
#include <utility>

namespace st
{

    BbandsNode::BbandsNode(std::unique_ptr<ValueNode> source, int period, double devUp, double devDown, BbandsOutput output)
        : TalibSourcedNode("BbandsNode", std::move(source))
        , period_(period)
        , devUp_(devUp)
        , devDown_(devDown)
        , output_(output)
    {
        validateTalibPeriod("BbandsNode", period_, 2);
        validateTalibWidth("BbandsNode stddev_up", devUp_);
        validateTalibWidth("BbandsNode stddev_down", devDown_);
    }

    int BbandsNode::prepare(const std::vector<Candle> &candles)
    {
        const std::string what = "BBANDS period " + std::to_string(period_);
        const int ownLookback = checkedTalibLookback(TA_BBANDS_Lookback(period_, devUp_, devDown_, TA_MAType_SMA), what);
        return prepareSourcedTalib(*source_, candles, ownLookback, cache_,
                                   [&](const std::vector<double> &input, int &outBegIdx, int &outNbElement,
                                       std::vector<double> &output) {
                                       std::vector<double> upper(input.size()), middle(input.size()), lower(input.size());
                                       const int last = static_cast<int>(input.size()) - 1;
                                       requireTalibSuccess(TA_BBANDS(0, last, input.data(), period_, devUp_, devDown_,
                                                                     TA_MAType_SMA, &outBegIdx, &outNbElement, upper.data(),
                                                                     middle.data(), lower.data()),
                                                           what);
                                       output = output_ == BbandsOutput::Upper    ? std::move(upper)
                                                : output_ == BbandsOutput::Middle ? std::move(middle)
                                                                                  : std::move(lower);
                                   });
    }
} // namespace st
