#include "rules/indicators/talib/talib_series.hpp"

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

    } // namespace

    int prepareTalibPeriodNode(ValueNode &source, const std::vector<Candle> &candles, int period,
                               TalibPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache)
    {
        ensureTalibInitialized();

        const int candlesSize = static_cast<int>(candles.size());
        cache.assign(candlesSize, std::numeric_limits<double>::quiet_NaN());

        // the source always prepares first (never short-circuited)
        const int sourceLookback = source.prepare(candles);
        const int ownLookback = lookbackFn(period);
        if (ownLookback < 0)
        {
            throw std::invalid_argument("TA-Lib rejected period " + std::to_string(period));
        }
        if (sourceLookback + ownLookback >= candlesSize)
        {
            // not enough bars: nothing computed, RuleStrategy rejects this lookback
            return sourceLookback + ownLookback;
        }

        // only the source's defined bars go to TA-Lib: its warm-up NaNs would poison the seed
        // Deliberate: a NaN AFTER the warm-up (e.g. a division by zero upstream) is passed
        // through; recursive indicators (EMA, RSI) then stay NaN → comparisons false → Flat.
        // To decide with the parser (S5): throw, or restart after the gap.
        std::vector<double> input;
        input.reserve(candlesSize - sourceLookback);
        for (int i = sourceLookback; i < candlesSize; i++)
        {
            input.push_back(source.eval(candles, i));
        }

        const int inputSize = static_cast<int>(input.size());
        std::vector<double> output(input.size());
        int outBegIdx = 0;
        int outNbElement = 0;
        const TA_RetCode code = fn(0, inputSize - 1, input.data(), period, &outBegIdx, &outNbElement, output.data());
        if (code != TA_SUCCESS)
        {
            throw std::invalid_argument("TA-Lib call failed with code " + std::to_string(code)
                                        + " (period " + std::to_string(period) + ")");
        }

        // TA-Lib packs its output at index 0: output[k] belongs to input bar outBegIdx + k
        for (int k = 0; k < outNbElement; k++)
        {
            cache[sourceLookback + outBegIdx + k] = output[k];
        }

        return sourceLookback + ownLookback;
    }
}
