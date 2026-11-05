#include "rules/conditions/compare/compare_node.hpp"

#include <algorithm>
#include <stdexcept>

// compare les 2 valueNode a la barre i selon l'operateur (>, >=, <, <=, ==, !=)
bool st::CompareNode::eval(const std::vector<Candle> &candles, int i) const {
    const double leftEval = this->left_->eval(candles, i);
    const double rightEval = this->right_->eval(candles, i);

    // Rappel IEEE 754 : toute comparaison impliquant un NaN est fausse, sauf
    // Neq qui est vraie. "not(a > b)" n'est donc PAS equivalent a `a <= b`.
    switch (this->compareOperation_) {
        case st::CompareOp::Gt:  { return leftEval >  rightEval; }
        case st::CompareOp::Gte: { return leftEval >= rightEval; }
        case st::CompareOp::Lt:  { return leftEval <  rightEval; }
        case st::CompareOp::Lte: { return leftEval <= rightEval; }
        case st::CompareOp::Eq:  { return leftEval == rightEval; }
        case st::CompareOp::Neq: { return leftEval != rightEval; }
    }
    throw std::logic_error("CompareNode: operateur de comparaison inconnu");
}

// chauffe = celle du plus lent des 2 enfants (ils sont en parallele)
int st::CompareNode::prepare(const std::vector<Candle> &candles) {
    const int leftLookback = this->left_->prepare(candles);
    const int rightLookback = this->right_->prepare(candles);
    return std::max(leftLookback, rightLookback);
}
