#include "rules/conditions/between/between_node.hpp"

#include <algorithm>
#include <cmath>

// verifie que         return low <= value && value <= high (si inclusive)
bool st::BetweenNode::eval(const std::vector<Candle> &candles, int i) const {
    const double value = this->value_->eval(candles, i);
    const double low = this->low_->eval(candles, i);
    const double high = this->high_->eval(candles, i);

    if (this->inclusive_) {
        return low <= value && value <= high;
    }
    return low < value && value < high;
}

// value, low and high are numbers at bar i
bool st::BetweenNode::defined(const std::vector<Candle> &candles, int i) const {
    return isNumberAt(*this->value_, candles, i) && isNumberAt(*this->low_, candles, i)
        && isNumberAt(*this->high_, candles, i);
}

// chauffe = celle du plus lent des 3 enfants (value, low, high)
int st::BetweenNode::prepare(const std::vector<Candle> &candles) {
    // Les TROIS enfants sont prepares, meme si l'un d'eux est une constante :
    // un enfant non prepare, c'est un cache d'indicateur vide.
    const int valueLookback = this->value_->prepare(candles);
    const int lowLookback = this->low_->prepare(candles);
    const int highLookback = this->high_->prepare(candles);
    return std::max({valueLookback, lowLookback, highLookback});
}
