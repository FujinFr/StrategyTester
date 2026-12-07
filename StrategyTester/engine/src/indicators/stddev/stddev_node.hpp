#pragma once

#include "indicators/talib/talib_period_node.hpp"

#include <memory>
#include <utility>

namespace st
{

    namespace detail
    {
        // TA_STDDEV with nbDev fixed to 1: brings it to the TalibPeriodFn shape
        inline TA_RetCode stddevOneDev(int startIdx, int endIdx, const double inReal[], int period,
                                       int *outBegIdx, int *outNBElement, double outReal[])
        {
            return TA_STDDEV(startIdx, endIdx, inReal, period, 1.0, outBegIdx, outNBElement, outReal);
        }

        // TA_STDDEV_Lookback with nbDev fixed to 1
        inline int stddevOneDevLookback(int period)
        {
            return TA_STDDEV_Lookback(period, 1.0);
        }
    } // namespace detail

    // Population standard deviation over the window, nbDev = 1 (TA_STDDEV). Lookback = source + period - 1.
    class StddevNode : public TalibPeriodNode
    {
    public:
        StddevNode(std::unique_ptr<ValueNode> source, int period)
            : TalibPeriodNode("StddevNode", std::move(source), period, 2, detail::stddevOneDev, detail::stddevOneDevLookback)
        {
        }
    };
} // namespace st
