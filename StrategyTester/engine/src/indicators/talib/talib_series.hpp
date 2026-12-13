#pragma once

#include "rules/node.hpp"

#include <ta-lib/ta_libc.h>

#include <limits>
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

    // Upper bound of a positive width (Bollinger stddev...); mirror of the schema's $defs/positiveNumber.
    inline constexpr double kMaxPositiveNumber = 1000.0;

    // Upper bound of a unit step (SAR acceleration / maximum); mirror of the schema's maximum 1.
    inline constexpr double kMaxUnitStep = 1.0;

    // Throws invalid_argument when value is not finite or outside ]0, upper].
    void validateTalibPositive(const std::string &name, double value, double upper);

    // validateTalibPositive with the schema's positiveNumber bound, ]0, kMaxPositiveNumber].
    void validateTalibWidth(const std::string &name, double value);

    // TA-Lib's companion of each function: warm-up bars it needs for a period.
    using TalibLookbackFn = int (*)(int optInTimePeriod);

    // Prepares `source`, runs `fn` over its defined values and fills `cache`
    // (one slot per candle, NaN during warm-up). Returns the node's lookback:
    // source lookback + lookbackFn(period) (= TA-Lib's outBegIdx).
    int prepareTalibPeriodNode(ValueNode &source, const std::vector<Candle> &candles, int period,
                               TalibPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache);

    // Prepares nothing: reads `source` from bar sourceLookback to the end, in order.
    // Throws invalid_argument on a NaN after the source's warm-up (it would poison
    // a recursive indicator until the last bar, silently — decision 22/11/2026).
    std::vector<double> definedSourceValues(const ValueNode &source, const std::vector<Candle> &candles,
                                            int sourceLookback);

    // TA-Lib packs its output at index 0: out[k] belongs to input bar outBegIdx + k,
    // i.e. to candle offset + outBegIdx + k (offset = bars skipped before the input).
    void scatterTalibOutput(std::vector<double> &cache, int offset, int outBegIdx, int outNbElement,
                            const std::vector<double> &out);

    // TA_xxx_Lookback returns -1 when it rejects its parameters
    int checkedTalibLookback(int lookback, const std::string &what);

    // Throws invalid_argument when a TA-Lib call did not return TA_SUCCESS
    void requireTalibSuccess(TA_RetCode code, const std::string &what);

    // TA_Initialize must run once per process before any TA function
    void ensureTalibInitialized();

    // Shared skeleton of every indicator that reads a `source` (single- or multi-output):
    // prepares the source, feeds TA-Lib its defined bars only, keeps ONE output series.
    // `run(input, outBegIdx, outNbElement, out)` calls the TA-Lib function and copies the
    // wanted output into `out`. Returns source lookback + ownLookback.
    template <typename Run>
    int prepareSourcedTalib(ValueNode &source, const std::vector<Candle> &candles, int ownLookback,
                            std::vector<double> &cache, Run run)
    {
        ensureTalibInitialized();

        const int candlesSize = static_cast<int>(candles.size());
        cache.assign(candlesSize, std::numeric_limits<double>::quiet_NaN());

        // the source always prepares first (never short-circuited)
        const int sourceLookback = source.prepare(candles);
        if (sourceLookback + ownLookback >= candlesSize)
        {
            // not enough bars: nothing computed, RuleStrategy rejects this lookback
            return sourceLookback + ownLookback;
        }

        // only the source's defined bars go to TA-Lib: its warm-up NaNs would poison the seed
        const std::vector<double> input = definedSourceValues(source, candles, sourceLookback);
        std::vector<double> output(input.size());
        int outBegIdx = 0;
        int outNbElement = 0;
        run(input, outBegIdx, outNbElement, output);
        scatterTalibOutput(cache, sourceLookback, outBegIdx, outNbElement, output);

        return sourceLookback + ownLookback;
    }

    // Signature shared by TA-Lib's high/low/close, single-period functions
    // (TA_ATR, TA_NATR, TA_ADX, TA_ADXR, TA_CCI, TA_WILLR, TA_DX).
    using TalibHlcPeriodFn = TA_RetCode (*)(int startIdx, int endIdx, const double inHigh[],
                                            const double inLow[], const double inClose[],
                                            int optInTimePeriod, int *outBegIdx,
                                            int *outNBElement, double outReal[]);

    // The candles' open/high/low/close/volume as arrays (TA-Lib wants one array per field, Candle is a struct).
    struct CandleColumns
    {
        std::vector<double> opens;
        std::vector<double> highs;
        std::vector<double> lows;
        std::vector<double> closes;
        std::vector<double> volumes;

        // index of the last candle, the `endIdx` TA-Lib wants (-1 when empty)
        int last() const { return static_cast<int>(highs.size()) - 1; }
    };

    CandleColumns candleColumns(const std::vector<Candle> &candles);

    // Shared skeleton of every leaf that reads the candles' columns (single- or multi-output):
    // feeds TA-Lib the columns and keeps ONE output series in `cache` (NaN during warm-up).
    // `run(columns, outBegIdx, outNbElement, out)` calls the TA-Lib function and copies the wanted
    // output into `out`. A leaf has no source, so the lookback is `ownLookback` alone.
    template <typename Run>
    int prepareHlcTalib(const std::vector<Candle> &candles, int ownLookback, std::vector<double> &cache, Run run)
    {
        ensureTalibInitialized();

        const int candlesSize = static_cast<int>(candles.size());
        cache.assign(candlesSize, std::numeric_limits<double>::quiet_NaN());
        if (ownLookback >= candlesSize)
        {
            // not enough bars: nothing computed, RuleStrategy rejects this lookback
            return ownLookback;
        }

        const CandleColumns columns = candleColumns(candles);
        std::vector<double> output(candlesSize);
        int outBegIdx = 0;
        int outNbElement = 0;
        run(columns, outBegIdx, outNbElement, output);
        scatterTalibOutput(cache, 0, outBegIdx, outNbElement, output);

        return ownLookback;
    }

    // Runs the single-period `fn` over the candles' high/low/close and fills `cache`
    // (NaN during warm-up). A leaf: no source, so the lookback is lookbackFn(period) alone.
    int prepareTalibHlcNode(const std::vector<Candle> &candles, int period,
                            TalibHlcPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache);
}
