#pragma once

#include "rules/node.hpp"

#include <memory>
#include <stdexcept>
#include <utility>

namespace st {

// comment ca evolue (monte ou baisse)
enum class TrendDir { Rising, Falling };
class TrendNode : public BoolNode {
private:
    std::unique_ptr<ValueNode> source_;
    TrendDir risingOrFalling_;
    int countedCandles_;

public:
    TrendNode(std::unique_ptr<ValueNode> source, TrendDir risingOrFalling, int countedCandles = 1)
    : source_(std::move(source)), risingOrFalling_(risingOrFalling), countedCandles_(countedCandles) {
        if (!source_) {
            throw std::invalid_argument("TrendNode: source must not be null");
        }
        if (countedCandles < 1) {
            throw std::invalid_argument("the number of counted candles should be at least 1");
        }
    };

    bool eval(const std::vector<Candle> &candles, int i) const override;
    bool defined(const std::vector<Candle> &candles, int i) const override;
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

}
