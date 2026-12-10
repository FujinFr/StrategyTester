#pragma once

#include "indicators/talib/talib_sourced_node.hpp"

#include <memory>

namespace st
{

    // The three series TA_MACD produces; the schema's "output" selects one.
    enum class MacdOutput
    {
        Macd,
        Signal,
        Hist
    };

    // Moving average convergence/divergence (TA_MACD). A multi-output indicator
    // stays ONE ValueNode: it keeps only the series named by `output`.
    // Lookback = source + (slow - 1) + (signal - 1).
    class MacdNode : public TalibSourcedNode
    {
    private:
        int fast_;
        int slow_;
        int signal_;
        MacdOutput output_;

    public:
        // throws invalid_argument on a null source, a period out of TA-Lib's range,
        // or fast >= slow (TA-Lib would swap them silently: the rule run must be the rule written)
        MacdNode(std::unique_ptr<ValueNode> source, int fast, int slow, int signal, MacdOutput output);

        // runs TA_MACD over the source and keeps the selected output
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
