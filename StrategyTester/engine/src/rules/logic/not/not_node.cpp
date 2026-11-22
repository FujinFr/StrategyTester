#include "rules/logic/not/not_node.hpp"

// inverse le boolNode qu'on lui a donne
bool st::NotNode::eval(const std::vector<Candle> &candles, int i) const {
    // not(NaN > 5) must stay false: an undefined operand is never inverted into true
    return this->operand_->defined(candles, i) && !this->operand_->eval(candles, i);
}

bool st::NotNode::defined(const std::vector<Candle> &candles, int i) const {
    return this->operand_->defined(candles, i);
}

// chauffe inchangee : la negation n'ajoute aucune barre, elle transmet
int st::NotNode::prepare(const std::vector<Candle> &candles) {
    return this->operand_->prepare(candles);
}
