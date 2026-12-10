#pragma once

#include "indicators/talib/talib_sourced_node.hpp"

#include <memory>

namespace st
{

    // The three bands TA_BBANDS produces; the schema's "output" selects one.
    enum class BbandsOutput
    {
        Upper,
        Middle,
        Lower
    };

    // Bollinger bands (TA_BBANDS, simple moving average, population standard
    // deviation). Keeps only the band named by `output`. Lookback = source + period - 1.
    class BbandsNode : public TalibSourcedNode
    {
    private:
        int period_;
        double devUp_;
        double devDown_;
        BbandsOutput output_;

    public:
        // throws invalid_argument on a null source, period < 2, or a width outside ]0, 1000]
        BbandsNode(std::unique_ptr<ValueNode> source, int period, double devUp, double devDown, BbandsOutput output);

        // runs TA_BBANDS over the source and keeps the selected band
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
