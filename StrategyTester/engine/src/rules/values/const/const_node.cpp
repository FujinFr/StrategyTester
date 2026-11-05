#include "rules/values/const/const_node.hpp"

double st::ConstNode::eval(const std::vector<st::Candle> &, int) const {
    return this->value_;
}
