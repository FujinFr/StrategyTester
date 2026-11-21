#pragma once

#include "rules/node.hpp"

#include <ta-lib/ta_libc.h>

#include <vector>

namespace st {

    // Signature shared by TA-Lib's single-series, single-period functions
    // (TA_SMA, TA_EMA, TA_RSI, TA_WMA, TA_ROC...).
    using TalibPeriodFn = TA_RetCode (*)(int startIdx, int endIdx, const double inReal[],
                                         int optInTimePeriod, int *outBegIdx,
                                         int *outNBElement, double outReal[]);

    // Prepares `source`, runs `fn` over its defined values and fills `cache`
    // (one slot per candle, NaN during warm-up). Returns the node's lookback:
    // source lookback + the bars TA-Lib skipped (its outBegIdx).
    int prepareTalibPeriodNode(ValueNode &source, const std::vector<Candle> &candles,
                               int period, TalibPeriodFn fn, std::vector<double> &cache);
}
