#include "indicators/macd/macd_node.hpp"

#include "indicators/talib/talib_series.hpp"

#include <stdexcept>
#include <string>
#include <utility>

namespace st
{

    MacdNode::MacdNode(std::unique_ptr<ValueNode> source, int fast, int slow, int signal, MacdOutput output)
        : TalibSourcedNode("MacdNode", std::move(source))
        , fast_(fast)
        , slow_(slow)
        , signal_(signal)
        , output_(output)
    {
        validateTalibPeriod("MacdNode fast_period", fast_, 2);
        // 3, not 2: fast_period >= 2 and fast_period < slow_period leave no valid pair with slow_period == 2
        validateTalibPeriod("MacdNode slow_period", slow_, 3);
        validateTalibPeriod("MacdNode signal_period", signal_, 1);
        if (fast_ >= slow_)
        {
            throw std::invalid_argument("MacdNode: fast_period (" + std::to_string(fast_) + ") must be < slow_period ("
                                        + std::to_string(slow_) + ")");
        }
    }

    int MacdNode::prepare(const std::vector<Candle> &candles)
    {
        const std::string what = "MACD " + std::to_string(fast_) + "/" + std::to_string(slow_) + "/" + std::to_string(signal_);
        const int ownLookback = checkedTalibLookback(TA_MACD_Lookback(fast_, slow_, signal_), what);
        return prepareSourcedTalib(*source_, candles, ownLookback, cache_,
                                   [&](const std::vector<double> &input, int &outBegIdx, int &outNbElement,
                                       std::vector<double> &output) {
                                       std::vector<double> macd(input.size()), signal(input.size()), hist(input.size());
                                       const int last = static_cast<int>(input.size()) - 1;
                                       requireTalibSuccess(TA_MACD(0, last, input.data(), fast_, slow_, signal_, &outBegIdx,
                                                                   &outNbElement, macd.data(), signal.data(), hist.data()),
                                                           what);
                                       output = output_ == MacdOutput::Macd     ? std::move(macd)
                                                : output_ == MacdOutput::Signal ? std::move(signal)
                                                                                : std::move(hist);
                                   });
    }
} // namespace st
