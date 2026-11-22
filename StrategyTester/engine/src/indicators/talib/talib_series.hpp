#pragma once

#include "rules/node.hpp"

#include <ta-lib/ta_libc.h>

#include <string>
#include <vector>

namespace st {

    // Signature shared by TA-Lib's single-series, single-period functions
    // (TA_SMA, TA_EMA, TA_RSI, TA_WMA, TA_ROC...).
    using TalibPeriodFn = TA_RetCode (*)(int startIdx, int endIdx, const double inReal[],
                                         int optInTimePeriod, int *outBegIdx,
                                         int *outNBElement, double outReal[]);

    // Upper bound of every TA-Lib period (TA-Lib's own limit).
    inline constexpr int kTalibMaxPeriod = 100000;

    // Throws invalid_argument when period is outside [minPeriod, kTalibMaxPeriod].
    void validateTalibPeriod(const std::string &name, int period, int minPeriod);

    // TA-Lib's companion of each function: warm-up bars it needs for a period.
    using TalibLookbackFn = int (*)(int optInTimePeriod);

    // Prepares `source`, runs `fn` over its defined values and fills `cache`
    // (one slot per candle, NaN during warm-up). Returns the node's lookback:
    // source lookback + lookbackFn(period) (= TA-Lib's outBegIdx).
    int prepareTalibPeriodNode(ValueNode &source, const std::vector<Candle> &candles, int period,
                               TalibPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache);

    // Signature shared by TA-Lib's high/low/close, single-period functions
    // (TA_ATR, TA_NATR, TA_ADX, TA_ADXR, TA_CCI, TA_WILLR, TA_DX).
    using TalibHlcPeriodFn = TA_RetCode (*)(int startIdx, int endIdx, const double inHigh[],
                                            const double inLow[], const double inClose[],
                                            int optInTimePeriod, int *outBegIdx,
                                            int *outNBElement, double outReal[]);

    // Runs `fn` over the candles' high/low/close and fills `cache` (NaN during
    // warm-up). A leaf: no source, so the lookback is lookbackFn(period) alone.
    int prepareTalibHlcNode(const std::vector<Candle> &candles, int period,
                            TalibHlcPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache);
}
