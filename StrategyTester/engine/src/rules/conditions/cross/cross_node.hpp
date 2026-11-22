#pragma once

#include "rules/node.hpp"

#include <memory>
#include <stdexcept>
#include <utility>

namespace st {

// quand 2 valeurs se croisent
enum class CrossDir { Above, Below };
class CrossNode : public BoolNode {
private:
    std::unique_ptr<ValueNode> left_, right_;
    CrossDir aboveOrBelow_;

public:
    CrossNode(std::unique_ptr<ValueNode> left, std::unique_ptr<ValueNode> right, CrossDir aboveOrBelow)
    : left_(std::move(left)), right_(std::move(right)), aboveOrBelow_(aboveOrBelow) {
        if (!left_ || !right_) {
            throw std::invalid_argument("CrossNode: left and right must not be null");
        }
    }

    bool eval(const std::vector<Candle> &candles, int i) const override;
    bool defined(const std::vector<Candle> &candles, int i) const override;
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

}
