#pragma once

#include "rules/node.hpp"

namespace st {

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

}
