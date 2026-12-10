#pragma once

#include "rules/node.hpp"

#include <vector>

namespace st
{

    // Base of every TA-Lib indicator whose series is computed once by prepare() and then only
    // indexed by eval(): it owns the cache (one slot per candle, NaN during warm-up) and the
    // read. A subclass fills `cache_` in its prepare() and keeps its own parameters.
    class TalibCachedNode : public ValueNode
    {
    protected:
        std::vector<double> cache_;

    public:
        // returns the indicator at the ith candle, as computed by prepare()
        double eval(const std::vector<Candle> &candles, int i) const override;

        // each indicator runs its TA-Lib function here and fills cache_
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override = 0;
    };
} // namespace st
