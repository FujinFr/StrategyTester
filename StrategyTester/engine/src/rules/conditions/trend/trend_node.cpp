#include "rules/conditions/trend/trend_node.hpp"

#include <cmath>
#include <stdexcept>

// regarde si on a monte ou baisse par rapport a la bougie "i" et "i - countedCandeles_"
bool st::TrendNode::eval(const std::vector<Candle> &candles, int i) const {
    const double current = this->source_->eval(candles, i);
    const double past = this->source_->eval(candles, i - this->countedCandles_);

    // Comparaison STRICTE : une valeur inchangee n'est ni en hausse ni en baisse
    switch (this->risingOrFalling_) {
        case st::TrendDir::Rising:  { return current > past; }
        case st::TrendDir::Falling: { return current < past; }
    }
    throw std::logic_error("TrendNode: sens de variation inconnu");
}

// both compared values are numbers
bool st::TrendNode::defined(const std::vector<Candle> &candles, int i) const {
    return isNumberAt(*this->source_, candles, i) && isNumberAt(*this->source_, candles, i - this->countedCandles_);
}

// chauffe = celle de la source + countedCandles_ (ils sont en serie, d'ou la somme)
int st::TrendNode::prepare(const std::vector<Candle> &candles) {
    // Composition en SERIE, pas en parallele : il faut d'abord que la source
    // soit valide, PUIS countedCandles_ barres de plus pour avoir un point de comparaison. D'ou une somme.
    const int sourceLookback = this->source_->prepare(candles);
    return sourceLookback + this->countedCandles_;
}
