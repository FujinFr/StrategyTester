#pragma once

#include "rules/node.hpp"

#include <algorithm>
#include <memory>
#include <stdexcept>
#include <utility>
#include <vector>

namespace st {

// noeuds pour lier (and et OR)
enum class LogicOp { And, Or };
class AndOrNode : public BoolNode {
private:
    std::vector<std::unique_ptr<BoolNode>> operands_;
    LogicOp logicalOperand_;

public:
    AndOrNode(std::vector<std::unique_ptr<BoolNode>> operands, LogicOp logicalOperand)
    : operands_(std::move(operands)), logicalOperand_(logicalOperand) {
        // minItems: 2 in the schema; an empty And would be vacuously true
        if (operands_.size() < 2) {
            throw std::invalid_argument("AndOrNode: at least 2 operands are required");
        }
        if (std::any_of(operands_.begin(), operands_.end(), [](const auto &op) { return !op; })) {
            throw std::invalid_argument("AndOrNode: operands must not be null");
        }
    }

    bool eval(const std::vector<Candle> &candles, int i) const override;
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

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
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

}
