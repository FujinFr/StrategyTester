#pragma once

#include "rules/node.hpp"

#include <algorithm>
#include <memory>
#include <stdexcept>
#include <utility>
#include <vector>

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
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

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
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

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
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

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
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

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
