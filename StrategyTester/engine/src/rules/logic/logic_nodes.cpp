#include "rules/logic/logic_nodes.hpp"

#include <algorithm>

// verifie les conditions en fonction de l'operateur et des nodes donnes
bool st::AndOrNode::eval(const std::vector<Candle> &candles, int i) const {
    const auto isTrue = [&candles, i](const std::unique_ptr<BoolNode> &operand) -> bool {
        return operand->eval(candles, i);
    };

    switch (this->logicalOperand_) {
        case st::LogicOp::And: {
            // TOUS les boolNodes sont vrais
            return std::all_of(this->operands_.begin(), this->operands_.end(), isTrue);
        }
        case st::LogicOp::Or: {
            // AU MOINS UN des boolNodes est vrai
            return std::any_of(this->operands_.begin(), this->operands_.end(), isTrue);
        }
    }
    throw std::logic_error("AndOrNode: operateur logique inconnu");
}

// chauffe = celle du plus lent de TOUS les operandes
int st::AndOrNode::prepare(const std::vector<Candle> &candles) {
    // Court-circuit INTERDIT ici : contrairement a eval(), tout operande doit
    // etre prepare, y compris ceux dont le lookback vaut 0. Une boucle
    // explicite, jamais un all_of/any_of.
    int lookback = 0;
    for (const std::unique_ptr<BoolNode> &operand : this->operands_) {
        lookback = std::max(lookback, operand->prepare(candles));
    }
    return lookback;
}

// inverse le boolNode qu'on lui a donne
bool st::NotNode::eval(const std::vector<Candle> &candles, int i) const {
    return !this->operand_->eval(candles, i);
}

// chauffe inchangee : la negation n'ajoute aucune barre, elle transmet
int st::NotNode::prepare(const std::vector<Candle> &candles) {
    return this->operand_->prepare(candles);
}
