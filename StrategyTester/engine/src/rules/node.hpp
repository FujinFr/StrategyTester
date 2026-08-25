#pragma once

#include "types.hpp"

namespace st {

class ValueNode {
public:
    virtual ~ValueNode() = default;
    virtual double eval(const std::vector<Candle>& candles, int i) const = 0;
    virtual double prepare(const std::vector<Candle>& candles){
        return 0;
    };
};

class BoolNode {
public:
    virtual ~BoolNode() = default;
    virtual bool eval(const std::vector<Candle>& candles, int i) = 0;
        virtual double prepare(const std::vector<Candle>& candles){
        return 0;
    };
};
}
