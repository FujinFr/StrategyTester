#include "indicators/talib/talib_series.hpp"

#include <array>
#include <charconv>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <string>

namespace st {

    int prepareTalibPeriodNode(ValueNode &source, const std::vector<Candle> &candles, int period,
                               TalibPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache)
    {
        const std::string what = "period " + std::to_string(period);
        const int ownLookback = checkedTalibLookback(lookbackFn(period), what);
        return prepareSourcedTalib(source, candles, ownLookback, cache,
                                   [&](const std::vector<double> &input, int &outBegIdx, int &outNbElement,
                                       std::vector<double> &output) {
                                       const int last = static_cast<int>(input.size()) - 1;
                                       requireTalibSuccess(fn(0, last, input.data(), period, &outBegIdx,
                                                              &outNbElement, output.data()),
                                                           what);
                                   });
    }

    CandleColumns candleColumns(const std::vector<Candle> &candles)
    {
        CandleColumns columns;
        columns.opens.reserve(candles.size());
        columns.highs.reserve(candles.size());
        columns.lows.reserve(candles.size());
        columns.closes.reserve(candles.size());
        columns.volumes.reserve(candles.size());
        for (const Candle &c : candles)
        {
            columns.opens.push_back(c.openPrice);
            columns.highs.push_back(c.highest);
            columns.lows.push_back(c.lowest);
            columns.closes.push_back(c.closePrice);
            columns.volumes.push_back(c.volume);
        }
        return columns;
    }

    int prepareTalibHlcNode(const std::vector<Candle> &candles, int period,
                            TalibHlcPeriodFn fn, TalibLookbackFn lookbackFn, std::vector<double> &cache)
    {
        const std::string what = "period " + std::to_string(period);
        const int ownLookback = checkedTalibLookback(lookbackFn(period), what);
        return prepareHlcTalib(candles, ownLookback, cache,
                               [&](const CandleColumns &columns, int &outBegIdx, int &outNbElement,
                                   std::vector<double> &output) {
                                   const int last = columns.last();
                                   requireTalibSuccess(fn(0, last, columns.highs.data(), columns.lows.data(),
                                                          columns.closes.data(), period, &outBegIdx, &outNbElement,
                                                          output.data()),
                                                       what);
                               });
    }

    void ensureTalibInitialized()
    {
        static const TA_RetCode initCode = TA_Initialize();
        if (initCode != TA_SUCCESS)
        {
            throw std::runtime_error("TA-Lib: TA_Initialize failed with code " + std::to_string(initCode));
        }
    }

    int checkedTalibLookback(int lookback, const std::string &what)
    {
        if (lookback < 0)
        {
            throw std::invalid_argument("TA-Lib rejected " + what);
        }
        return lookback;
    }

    void requireTalibSuccess(TA_RetCode code, const std::string &what)
    {
        if (code != TA_SUCCESS)
        {
            throw std::invalid_argument("TA-Lib call failed with code " + std::to_string(code) + " (" + what + ")");
        }
    }

    std::vector<double> definedSourceValues(const ValueNode &source, const std::vector<Candle> &candles,
                                            int sourceLookback)
    {
        const int candlesSize = static_cast<int>(candles.size());
        std::vector<double> input;
        input.reserve(candlesSize - sourceLookback);
        for (int i = sourceLookback; i < candlesSize; i++)
        {
            const double value = source.eval(candles, i);
            if (std::isnan(value))
            {
                throw std::invalid_argument("indicator source is NaN at bar " + std::to_string(i)
                                            + " (after its warm-up): e.g. a division by zero in the source");
            }
            input.push_back(value);
        }
        return input;
    }

    void scatterTalibOutput(std::vector<double> &cache, int offset, int outBegIdx, int outNbElement,
                            const std::vector<double> &out)
    {
        for (int k = 0; k < outNbElement; k++)
        {
            cache[offset + outBegIdx + k] = out[k];
        }
    }

    void validateTalibPeriod(const std::string &name, int period, int minPeriod)
    {
        if (period < minPeriod || period > kTalibMaxPeriod)
        {
            throw std::invalid_argument(name + ": period must be in [" + std::to_string(minPeriod) + ", "
                                        + std::to_string(kTalibMaxPeriod) + "], got " + std::to_string(period));
        }
    }

    namespace
    {
        // shortest text that reads back as the same double: a refused 1.0000001 must not be reported as "1"
        std::string exactText(double value)
        {
            std::array<char, 32> buffer{};
            const auto result = std::to_chars(buffer.data(), buffer.data() + buffer.size(), value);
            return std::string(buffer.data(), result.ptr);
        }
    } // namespace

    void validateTalibPositive(const std::string &name, double value, double upper)
    {
        if (!std::isfinite(value) || value <= 0.0 || value > upper)
        {
            throw std::invalid_argument(name + ": must be in ]0, " + exactText(upper) + "], got " + exactText(value));
        }
    }

    void validateTalibWidth(const std::string &name, double value)
    {
        validateTalibPositive(name, value, kMaxPositiveNumber);
    }
}
