#include "./sma_crossover.hpp" // def du .h
#include "../indicators.hpp" // pour la fonction sma()

#include <vector>

/*
BUT:
   savoir si on long ou on short pour ensuite voir ce qu'aurait fait l'algo/le gars qui achete

OPTI:
   pour pas calculer a chaque fois (perte de perfs car o(n)) => on stocke ds (fast/slow)Sum la somme
   des valeurs sur la periode donnee
*/

st::Signal st::SmaCrossover::next(const std::vector<double>& close, int i) const {

    // maj le fastSum pour ne pas calculer st::sma() a chaque fois
    if (i == fast - 1)
        fastSum = st::sma(close, i, fast) * fast;
    else if (i >= fast)
        fastSum += close[i] - close[i - fast];

    // pareil avec le slowSum
    if (i == slow - 1)
        slowSum = st::sma(close, i, slow) * slow;
    else if (i >= slow)
        slowSum += close[i] - close[i - slow];

    double smaFast = fastSum / fast;
    double smaSlow = slowSum / slow;

    if (smaSlow == -1 || smaFast == -1 || (smaFast == smaSlow)) {
        return Signal::Flat;
    }

    // prix actuels montent plus que la tendance ==> long
    if (smaFast > smaSlow) {
        return Signal::Long;
    }

    // prix actuels plus faibles que la tendance ==> short
    return Signal::Short;
}
