#pragma once

#include "indicators/talib/talib_series.hpp"
#include "rules/node.hpp"

#include <memory>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace st
{

    // Base of every indicator computed by one single-series, single-period
    // TA-Lib function (SMA, EMA, RSI, WMA, ROC...). A concrete node only names
    // itself and picks its TA-Lib pair: `SmaNode(src, p) : TalibPeriodNode("SmaNode", ..., TA_SMA, TA_SMA_Lookback)`.
    class TalibPeriodNode : public ValueNode
    {
    private:
        std::unique_ptr<ValueNode> source_;
        std::vector<double> cache_;
        int period_;
        TalibPeriodFn fn_;
        TalibLookbackFn lookbackFn_;

    protected:
        TalibPeriodNode(const std::string &name, std::unique_ptr<ValueNode> source, int period,
                        int minPeriod, TalibPeriodFn fn, TalibLookbackFn lookbackFn)
            : source_(std::move(source))
            , period_(period)
            , fn_(fn)
            , lookbackFn_(lookbackFn)
        {
            if (source_ == nullptr)
            {
                throw std::invalid_argument(name + ": source cannot be null");
            }

            validateTalibPeriod(name, period_, minPeriod);
        }

    public:
        // returns the indicator at the ith candle, as computed by prepare()
        double eval(const std::vector<Candle> &candles, int i) const override;

        // runs the TA-Lib function over the source; lookback = source + TA_xxx_Lookback(period)
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
