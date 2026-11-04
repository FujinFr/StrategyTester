#pragma once

#include "core/common_types/types.hpp"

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

class BoolNode {
public:
    virtual ~BoolNode() = default;
    virtual bool eval(const std::vector<Candle>& candles, int i) const = 0;
        [[nodiscard("Cannot ignore the returned value")]] virtual int prepare(const std::vector<Candle>&){
        return 0;
    };
};
}
