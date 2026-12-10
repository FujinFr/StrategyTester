#include "indicators/stoch/stoch_node.hpp"

#include "indicators/talib/talib_series.hpp"

#include <string>
#include <utility>

namespace st
{

    StochNode::StochNode(int fastK, int slowK, int slowD, StochOutput output)
        : fastK_(fastK)
        , slowK_(slowK)
        , slowD_(slowD)
        , output_(output)
    {
        validateTalibPeriod("StochNode fastk_period", fastK_, 1);
        validateTalibPeriod("StochNode slowk_period", slowK_, 1);
        validateTalibPeriod("StochNode slowd_period", slowD_, 1);
    }

    int StochNode::prepare(const std::vector<Candle> &candles)
    {
        const std::string what = "STOCH " + std::to_string(fastK_) + "/" + std::to_string(slowK_) + "/" + std::to_string(slowD_);
        const int ownLookback = checkedTalibLookback(
            TA_STOCH_Lookback(fastK_, slowK_, TA_MAType_SMA, slowD_, TA_MAType_SMA), what);
        return prepareHlcTalib(candles, ownLookback, cache_,
                               [&](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                   std::vector<double> &output) {
                                   const int last = columns.last();
                                   std::vector<double> slowK(output.size()), slowD(output.size());
                                   requireTalibSuccess(TA_STOCH(0, last, columns.highs.data(), columns.lows.data(),
                                                                columns.closes.data(), fastK_, slowK_, TA_MAType_SMA,
                                                                slowD_, TA_MAType_SMA, &outBegIdx, &outNbElement,
                                                                slowK.data(), slowD.data()),
                                                       what);
                                   output = output_ == StochOutput::K ? std::move(slowK) : std::move(slowD);
                               });
    }
} // namespace st
