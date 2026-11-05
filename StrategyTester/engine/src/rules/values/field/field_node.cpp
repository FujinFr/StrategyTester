#include "rules/values/field/field_node.hpp"

double st::FieldNode::eval(const std::vector<Candle> &candles, int i) const {
    switch (this->OHLVC_field_) {
        case st::Field::Open:
            return candles[i].openPrice;
        case st::Field::High:
            return candles[i].highest;
        case st::Field::Low:
            return candles[i].lowest;
        case st::Field::Close:
            return candles[i].closePrice;
        case st::Field::Volume:
            return candles[i].volume;
    }
}
