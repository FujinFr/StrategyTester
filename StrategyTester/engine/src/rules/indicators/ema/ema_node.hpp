#pragma once

#include <memory>
#include <stdexcept>
#include <utility>
#include <vector>

#include "rules/node.hpp"

namespace st
{

    class EmaNode : public ValueNode
    {
    private:
        std::unique_ptr<ValueNode> source_;
        std::vector<double> cache_;
        int period_;

    public:
        EmaNode(std::unique_ptr<ValueNode> source, int period)
            : source_(std::move(source))
            , period_(period)
        {
            if (source_ == nullptr)
            {
                throw std::invalid_argument("EmaNode: source cannot be null");
            }

            if (period_ <= 0)
            {
                throw std::invalid_argument("EmaNode: period must be greater than 0");
            }
        }

        double eval(const std::vector<Candle> &candles, int i) const override;

        [[nodiscard("Cannot ignore the returned value")]]
        int prepare(const std::vector<Candle> &candles) override;
    };
} // namespace st
