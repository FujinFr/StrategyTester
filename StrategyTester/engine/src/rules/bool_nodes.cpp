#include "./bool_nodes.hpp"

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

// dit si les 2 valeurs se croisent SUR cette barre, pas tant que l'etat dure
bool st::CrossNode::eval(const std::vector<Candle> &candles, int i) const {
    // Le croisement compare DEUX barres : l'etat precedent et l'etat courant
    // Lire i-1 n'est licite que parce que prepare() renvoie au moins 1, ce qui
    // fait renvoyer Flat a la barre 0.
    const double leftPrevious = this->left_->eval(candles, i - 1);
    const double rightPrevious = this->right_->eval(candles, i - 1);
    const double leftCurrent = this->left_->eval(candles, i);
    const double rightCurrent = this->right_->eval(candles, i);

    switch (this->aboveOrBelow_) {
        case st::CrossDir::Above: {
            return leftPrevious <= rightPrevious && leftCurrent > rightCurrent;
        }
        case st::CrossDir::Below: {
            return leftPrevious >= rightPrevious && leftCurrent < rightCurrent;
        }
    }
    throw std::logic_error("CrossNode: sens de croisement inconnu");
}

// chauffe = celle du plus lent des 2 enfants, + 1 barre pour pouvoir lire i-1
int st::CrossNode::prepare(const std::vector<Candle> &candles) {
    const int leftLookback = this->left_->prepare(candles);
    const int rightLookback = this->right_->prepare(candles);

    // +1 : le noeud a besoin d'une barre de plus que ses enfants pour disposer
    // d'un etat precedent. Ce n'est pas une precision de chauffe, c'est ce qui
    // empeche eval() de lire candles[-1].
    return std::max(leftLookback, rightLookback) + 1;
}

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

// chauffe = celle du plus lent des 3 enfants (value, low, high)
int st::BetweenNode::prepare(const std::vector<Candle> &candles) {
    // Les TROIS enfants sont prepares, meme si l'un d'eux est une constante :
    // un enfant non prepare, c'est un cache d'indicateur vide.
    const int valueLookback = this->value_->prepare(candles);
    const int lowLookback = this->low_->prepare(candles);
    const int highLookback = this->high_->prepare(candles);
    return std::max({valueLookback, lowLookback, highLookback});
}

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

// chauffe = celle de la source + countedCandles_ (ils sont en serie, d'ou la somme)
int st::TrendNode::prepare(const std::vector<Candle> &candles) {
    // Composition en SERIE, pas en parallele : il faut d'abord que la source
    // soit valide, PUIS countedCandles_ barres de plus pour avoir un point de comparaison. D'ou une somme.
    const int sourceLookback = this->source_->prepare(candles);
    return sourceLookback + this->countedCandles_;
}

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
