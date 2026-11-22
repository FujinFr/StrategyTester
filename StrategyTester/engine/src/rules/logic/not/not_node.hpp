#pragma once

#include "rules/node.hpp"

#include <memory>
#include <stdexcept>
#include <utility>
#include <vector>

namespace st {

class NotNode : public BoolNode {
private:
    std::unique_ptr<BoolNode> operand_;

public:
    explicit NotNode(std::unique_ptr<BoolNode> operand)
    : operand_(std::move(operand)) {
        if (!operand_) {
            throw std::invalid_argument("NotNode: operand must not be null");
        }
    }

    bool eval(const std::vector<Candle> &candles, int i) const override;
    bool defined(const std::vector<Candle> &candles, int i) const override;
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

}
