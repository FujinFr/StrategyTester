#include "indicators/talib/talib_cached_node.hpp"

namespace st
{

    double TalibCachedNode::eval(const std::vector<Candle> &, int i) const
    {
        return cache_[i];
    }
} // namespace st
