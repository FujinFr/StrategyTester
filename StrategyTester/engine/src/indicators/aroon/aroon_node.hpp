#pragma once

#include "indicators/talib/talib_cached_node.hpp"

#include <vector>

namespace st
{

    // The three series the schema's "output" selects from: TA_AROON gives up and down,
    // the oscillator is their difference (TA_AROONOSC's definition).
    enum class AroonOutput
    {
        Up,
        Down,
        Osc
    };

    // Aroon (TA_AROON), 0..100; osc = up - down, -100..100. A multi-output indicator stays
    // ONE ValueNode. A LEAF: it reads high/low directly, it has no `source` (see schema v_aroon).
    // Lookback = period (the window is period + 1 bars), the same for the three outputs.
    class AroonNode : public TalibCachedNode
    {
    private:
        int period_;
        AroonOutput output_;

    public:
        // throws invalid_argument when the period is outside [2, 100000] (TA-Lib's minimum is 2)
        AroonNode(int period, AroonOutput output);

        // runs TA_AROON over high/low and keeps the selected output
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
