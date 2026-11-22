#pragma once

#include "rules/node.hpp"

#include <memory>
#include <stdexcept>
#include <utility>

namespace st {

// Savoir et preparer les noeuds contenus entre 2 autres (low et high)
class BetweenNode : public BoolNode {
private:
    std::unique_ptr<ValueNode> value_, low_, high_;
        bool inclusive_;

public:
    BetweenNode(std::unique_ptr<ValueNode> value, std::unique_ptr<ValueNode> low, std::unique_ptr<ValueNode> high, bool inclusiveOrNot = true)
    : value_(std::move(value)), low_(std::move(low)), high_(std::move(high)), inclusive_(inclusiveOrNot) {
        if (!value_ || !low_ || !high_) {
            throw std::invalid_argument("BetweenNode: value, low and high must not be null");
        }
    }

    bool eval(const std::vector<Candle> &candles, int i) const override;
    bool defined(const std::vector<Candle> &candles, int i) const override;
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

}
