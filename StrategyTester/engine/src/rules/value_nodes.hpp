#pragma once

#include "rules/node.hpp"

#include <memory>
#include <stdexcept>
#include <utility>

namespace st {

// une valeur (un double)
class ConstNode : public ValueNode {
private:
    double value_;

public:
    // empecher les conversions implicites
    explicit ConstNode(double value) : value_(value) {}
    double eval(const std::vector<Candle> &, int) const override;
};

// l'etat du OHLC (Open, Highest...)
enum class Field { Open, High, Low, Close, Volume };
class FieldNode : public ValueNode {
private:
    Field OHLVC_field_;

public:
        // empecher les conversions implicites
    explicit FieldNode(Field field) : OHLVC_field_(field) {}
    double eval(const std::vector<Candle> &candles, int i) const override;
};

// operation sur 2 autres ValueNode (ex: mul, add....)
enum class Op { Add, Sub, Mul, Div };
class ArithNode : public ValueNode {
private:
    std::unique_ptr<ValueNode> left_, right_;
    Op operation_on_value_node_;

public:
    ArithNode(std::unique_ptr<ValueNode> left, std::unique_ptr<ValueNode> right, Op operation)
        : left_(std::move(left)), right_(std::move(right)), operation_on_value_node_(operation) {
        if (!left_ || !right_) {
            throw std::invalid_argument("ArithNode: left and right must not be null");
        }
    }

    double eval(const std::vector<Candle> &candles, int i) const override;
    [[nodiscard("Cannot ignore the returned value")]] int prepare(const std::vector<Candle> &candles) override;
};

}
