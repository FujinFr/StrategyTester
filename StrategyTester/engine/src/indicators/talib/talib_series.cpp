#include "indicators/talib/talib_series.hpp"

#include <cmath>
#include <limits>
#include <stdexcept>
#include <string>

namespace st {

    namespace {

        // TA_Initialize must run once per process before any TA function.
        void ensureTalibInitialized()
        {
            static const TA_RetCode initCode = TA_Initialize();
            if (initCode != TA_SUCCESS)
            {
                throw std::runtime_error("TA-Lib: TA_Initialize failed with code " + std::to_string(initCode));
            }
        }

        // TA_xxx_Lookback returns -1 when it rejects the period
        int checkedLookback(TalibLookbackFn lookbackFn, int period)
        {
            const int lookback = lookbackFn(period);
            if (lookback < 0)
            {
                throw std::invalid_argument("TA-Lib rejected period " + std::to_string(period));
            }
            return lookback;
        }

        void requireTalibSuccess(TA_RetCode code, int period)
        {
            if (code != TA_SUCCESS)
            {
                throw std::invalid_argument("TA-Lib call failed with code " + std::to_string(code)
                                            + " (period " + std::to_string(period) + ")");
            }
        }

    } // namespace

    void validateTalibPeriod(const std::string &name, int period, int minPeriod)
    {
        if (period < minPeriod || period > kTalibMaxPeriod)
        {
            throw std::invalid_argument(name + ": period must be in [" + std::to_string(minPeriod) + ", "
                                        + std::to_string(kTalibMaxPeriod) + "], got " + std::to_string(period));
        }
    }

    int prepareTalibPeriodNode(ValueNode &source, const std::vector<Candle> &candles, int period,
                               TalibPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache)
    {
        ensureTalibInitialized();

        const int candlesSize = static_cast<int>(candles.size());
        cache.assign(candlesSize, std::numeric_limits<double>::quiet_NaN());

        // the source always prepares first (never short-circuited)
        const int sourceLookback = source.prepare(candles);
        const int ownLookback = checkedLookback(lookbackFn, period);
        if (sourceLookback + ownLookback >= candlesSize)
        {
            // not enough bars: nothing computed, RuleStrategy rejects this lookback
            return sourceLookback + ownLookback;
        }

        // only the source's defined bars go to TA-Lib: its warm-up NaNs would poison the seed
        std::vector<double> input;
        input.reserve(candlesSize - sourceLookback);
        for (int i = sourceLookback; i < candlesSize; i++)
        {
            const double value = source.eval(candles, i);
            // a NaN after the warm-up (e.g. div by zero in the source) would poison
            // EMA/RSI until the last bar, silently: refuse it (decision 22/11/2026)
            if (std::isnan(value))
            {
                throw std::invalid_argument("indicator source is NaN at bar " + std::to_string(i)
                                            + " (after its warm-up): e.g. a division by zero in the source");
            }
            input.push_back(value);
        }

        const int inputSize = static_cast<int>(input.size());
        std::vector<double> output(input.size());
        int outBegIdx = 0;
        int outNbElement = 0;
        const TA_RetCode code = fn(0, inputSize - 1, input.data(), period, &outBegIdx, &outNbElement, output.data());
        requireTalibSuccess(code, period);

        // TA-Lib packs its output at index 0: output[k] belongs to input bar outBegIdx + k
        for (int k = 0; k < outNbElement; k++)
        {
            cache[sourceLookback + outBegIdx + k] = output[k];
        }

        return sourceLookback + ownLookback;
    }

    int prepareTalibHlcNode(const std::vector<Candle> &candles, int period,
                            TalibHlcPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache)
    {
        ensureTalibInitialized();

        const int candlesSize = static_cast<int>(candles.size());
        cache.assign(candlesSize, std::numeric_limits<double>::quiet_NaN());

        const int lookback = checkedLookback(lookbackFn, period);
        if (lookback >= candlesSize)
        {
            // not enough bars: nothing computed, RuleStrategy rejects this lookback
            return lookback;
        }

        // Candle is an array of structs; TA-Lib wants one array per field
        std::vector<double> highs, lows, closes;
        highs.reserve(candlesSize);
        lows.reserve(candlesSize);
        closes.reserve(candlesSize);
        for (const Candle &c : candles)
        {
            highs.push_back(c.highest);
            lows.push_back(c.lowest);
            closes.push_back(c.closePrice);
        }

        std::vector<double> output(candlesSize);
        int outBegIdx = 0;
        int outNbElement = 0;
        const TA_RetCode code = fn(0, candlesSize - 1, highs.data(), lows.data(), closes.data(), period,
                                   &outBegIdx, &outNbElement, output.data());
        requireTalibSuccess(code, period);

        // TA-Lib packs its output at index 0: output[k] belongs to candle outBegIdx + k
        for (int k = 0; k < outNbElement; k++)
        {
            cache[outBegIdx + k] = output[k];
        }

        return lookback;
    }
}
