#include "rules/values/value_nodes.hpp"
#include <algorithm>
#include <cmath>
#include <limits>

double st::ConstNode::eval(const std::vector<st::Candle> &, int) const {
    return this->value_;
}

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

double st::ArithNode::eval(const std::vector<Candle> &candles, int i) const {
    // eval les 2 enfants sur les memes bougies
    double leftEval = this->left_->eval(candles, i);
    double rightEval = this->right_->eval(candles, i);

    switch (this->operation_on_value_node_) {
        case st::Op::Add:
            {
                return leftEval + rightEval;
            }
        case st::Op::Sub:
            {
                return leftEval - rightEval;
            }
        case st::Op::Mul:
            {
                return leftEval * rightEval;
            }
        case st::Op::Div:
            {
                double resDiv = leftEval / rightEval;
                return (std::isfinite(resDiv) == false) ? std::numeric_limits<double>::quiet_NaN()
                                                           : resDiv;
            }
    }
}

[[nodiscard("Cannot ignore the returned value")]] int st::ArithNode::prepare(const std::vector<Candle> &candles) {
    return std::max(this->left_->prepare(candles), this->right_->prepare(candles));
}


