#pragma once

#include "core/common_types/types.hpp"

#include <cmath>
#include <vector>

namespace st {

class ValueNode {
public:
    virtual ~ValueNode() = default;
    virtual double eval(const std::vector<Candle>& candles, int i) const = 0;
    [[nodiscard("Cannot ignore the returned value")]] virtual int prepare(const std::vector<Candle>&){
        return 0;
    };
};

// true when `node` yields a number (not NaN) at bar i: the building block of BoolNode::defined
inline bool isNumberAt(const ValueNode& node, const std::vector<Candle>& candles, int i) {
    return !std::isnan(node.eval(candles, i));
}

class BoolNode {
public:
    virtual ~BoolNode() = default;
    virtual bool eval(const std::vector<Candle>& candles, int i) const = 0;
    // false when a value this condition reads is NaN at bar i (e.g. a division
    // by zero upstream). Lets NotNode return false instead of !false == true:
    // decision 22/11/2026 "NaN -> Flat", never a phantom position.
    virtual bool defined(const std::vector<Candle>&, int) const { return true; }
        [[nodiscard("Cannot ignore the returned value")]] virtual int prepare(const std::vector<Candle>&){
        return 0;
    };
};
}
