#pragma once

#include "rules/node.hpp"

#include <memory>
#include <stdexcept>
#include <utility>

namespace st {

// comparer 2 value Node
enum class CompareOp { Gt, Gte, Lt, Lte, Eq, Neq };
class CompareNode : public BoolNode {
private:
    std::unique_ptr<ValueNode> left_, right_;
    CompareOp compareOperation_;
public:
    CompareNode(std::unique_ptr<ValueNode> left, std::unique_ptr<ValueNode> right, CompareOp operation) 
    : left_(std::move(left)), right_(std::move(right)), compareOperation_(operation) {
        if (!left_ || !right_) {
            throw std::invalid_argument("CompareNode: left and right must not be null");
        }
    }

    bool eval(const std::vector<Candle> &candles, int i) const override;
    bool defined(const std::vector<Candle> &candles, int i) const override;
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

}
