#include "sma_node.hpp"

#include "indicators/sma/sma.hpp"

#include <limits>

namespace st {

    // returns the value at the ith candle AS THE SMA would be at that ith candle
    double SmaNode::eval(const std::vector<Candle> &, int i) const
    {
        return this->cache_[i];
    }

    // computes the values with the SMA + stores in the cache_ FOR EACH CANDLE
    int SmaNode::prepare(const std::vector<Candle> &candles)
    {
        const int candlesSize = static_cast<int>(candles.size());

        // new beginning
        this->cache_.assign(candlesSize, std::numeric_limits<double>::quiet_NaN());

        // the child fills its own cache first, and tells how many bars it needs to warm up
        const int sourceLookback = this->source_->prepare(candles);
        const int lookback = sourceLookback + period_ - 1;

        std::vector<double> sourceSeries;
        sourceSeries.reserve(candlesSize);

        for (int i = 0; i < candlesSize; i++)
        {
            // the value for the ith candle
            const double sourceValue = this->source_->eval(candles, i);

            // makes the historic
            sourceSeries.push_back(sourceValue);

            if (i >= lookback){
                this->cache_[i] = st::sma(sourceSeries, i, period_);
            }
        }

        return lookback;
    }
}