#include "rules/conditions/cross/cross_node.hpp"

#include <algorithm>
#include <cmath>
#include <stdexcept>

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

// the four values (i-1 and i, both sides) are numbers
bool st::CrossNode::defined(const std::vector<Candle> &candles, int i) const {
    return isNumberAt(*this->left_, candles, i - 1) && isNumberAt(*this->right_, candles, i - 1)
        && isNumberAt(*this->left_, candles, i) && isNumberAt(*this->right_, candles, i);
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
