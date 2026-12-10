#pragma once

#include "indicators/talib/talib_series.hpp"
#include "indicators/talib/talib_sourced_node.hpp"

#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace st
{

    // Base of every indicator computed by one single-series, single-period
    // TA-Lib function (SMA, EMA, RSI, WMA, ROC...). A concrete node only names
    // itself and picks its TA-Lib pair: `SmaNode(src, p) : TalibPeriodNode("SmaNode", ..., TA_SMA, TA_SMA_Lookback)`.
    class TalibPeriodNode : public TalibSourcedNode
    {
    private:
        int period_;
        TalibPeriodFn fn_;
        TalibLookbackFn lookbackFn_;

    protected:
        TalibPeriodNode(const std::string &name, std::unique_ptr<ValueNode> source, int period,
                        int minPeriod, TalibPeriodFn fn, TalibLookbackFn lookbackFn)
            : TalibSourcedNode(name, std::move(source))
            , period_(period)
            , fn_(fn)
            , lookbackFn_(lookbackFn)
        {
            validateTalibPeriod(name, period_, minPeriod);
        }

    public:
        // runs the TA-Lib function over the source; lookback = source + TA_xxx_Lookback(period)
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
