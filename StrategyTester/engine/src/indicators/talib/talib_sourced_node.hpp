#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <memory>
#include <string>
#include <vector>

namespace st
{

    // Base of every TA-Lib indicator that reads a `source`: single-period nodes (TalibPeriodNode)
    // and multi-output ones (MACD, BBANDS, STOCHRSI...). It owns the source; the cache and eval
    // come from TalibCachedNode, a subclass keeps its own parameters and prepare().
    class TalibSourcedNode : public TalibCachedNode
    {
    protected:
        std::unique_ptr<ValueNode> source_;

        // throws invalid_argument "<name>: source cannot be null" on a null source
        TalibSourcedNode(const std::string &name, std::unique_ptr<ValueNode> source);

    };
} // namespace st
