#pragma once

#include "indicators/talib/talib_series.hpp"

#include <string>
#include <vector>

namespace st
{

    // Base of every indicator computed by one high/low/close, single-period
    // TA-Lib function (ATR, NATR, ADX, ADXR, CCI, WILLR, DX). A LEAF: it reads
    // the candles directly and has no `source` (see schema v_hlc).
    class TalibHlcNode : public ValueNode
    {
    private:
        std::vector<double> cache_;
        int period_;
        TalibHlcPeriodFn fn_;
        TalibLookbackFn lookbackFn_;

    protected:
        TalibHlcNode(const std::string &name, int period, int minPeriod, TalibHlcPeriodFn fn,
                     TalibLookbackFn lookbackFn)
            : period_(period)
            , fn_(fn)
            , lookbackFn_(lookbackFn)
        {
            validateTalibPeriod(name, period_, minPeriod);
        }

    public:
        // returns the indicator at the ith candle, as computed by prepare()
        double eval(const std::vector<Candle> &candles, int i) const override;

        // runs the TA-Lib function over high/low/close; lookback = TA_xxx_Lookback(period)
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
