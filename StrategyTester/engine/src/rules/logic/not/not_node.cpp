#include "rules/logic/not/not_node.hpp"

// inverse le boolNode qu'on lui a donne
bool st::NotNode::eval(const std::vector<Candle> &candles, int i) const {
    return !this->operand_->eval(candles, i);
}

// chauffe inchangee : la negation n'ajoute aucune barre, elle transmet
int st::NotNode::prepare(const std::vector<Candle> &candles) {
    return this->operand_->prepare(candles);
}
