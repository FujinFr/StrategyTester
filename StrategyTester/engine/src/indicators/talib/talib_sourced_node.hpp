#pragma once

#include "rules/node.hpp"

#include <memory>
#include <string>
#include <vector>

namespace st
{

    // Base of every TA-Lib indicator that reads a `source` and keeps one series in a
    // cache filled by prepare(): single-period nodes (TalibPeriodNode) and multi-output
    // ones (MACD, BBANDS...). It owns the source and the cache; a subclass keeps its own
    // parameters and prepare().
    class TalibSourcedNode : public ValueNode
    {
    protected:
        std::unique_ptr<ValueNode> source_;
        std::vector<double> cache_;

        // throws invalid_argument "<name>: source cannot be null" on a null source
        TalibSourcedNode(const std::string &name, std::unique_ptr<ValueNode> source);

    public:
        // returns the indicator at the ith candle, as computed by prepare()
        double eval(const std::vector<Candle> &candles, int i) const override;

        // each indicator runs its TA-Lib function over the source here
        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override = 0;
    };
} // namespace st
