#pragma once

#include "rules/node.hpp"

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

}
