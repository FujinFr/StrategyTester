#include "./sma_crossover.hpp" // def du .h

#include <numeric>
#include <vector>

/*
BUT:
   savoir si on long ou on short pour ensuite voir ce qu'aurait fait l'algo/le gars qui achete

OPTI:
   pour pas calculer a chaque fois (perte de perfs car o(n)) => on stocke ds (fast/slow)Sum la somme
   des valeurs sur la periode donnee
*/

namespace {

    // sum of the closes of the `period` candles ending at i (seed of the rolling sums)
    double sumOfCloses(const std::vector<st::Candle>& candles, int i, int period) {
        return std::accumulate(candles.begin() + i - period + 1, candles.begin() + i + 1, 0.0,
                               [](double acc, const st::Candle& c) { return acc + c.closePrice; });
    }
}

st::Signal st::SmaCrossover::next(const std::vector<st::Candle>& candles, int i) const {

    // maj le fastSum : somme initiale une fois, puis glissante
    if (i == fast - 1)
        fastSum = sumOfCloses(candles, i, fast);
    else if (i >= fast)
        fastSum += candles[i].closePrice - candles[i - fast].closePrice;

    // pareil avec le slowSum
    if (i == slow - 1)
        slowSum = sumOfCloses(candles, i, slow);
    else if (i >= slow)
        slowSum += candles[i].closePrice - candles[i - slow].closePrice;

    // les moyennes sur le nbr de ougies traitees
    double smaFast = fastSum / fast;
    double smaSlow = slowSum / slow;

    if (i < slow - 1  || i < fast - 1 || (smaFast == smaSlow)) {
        return Signal::Flat;
    }

    // prix actuels montent plus que la tendance ==> long
    if (smaFast > smaSlow) {
        return Signal::Long;
    }

    // prix actuels plus faibles que la tendance ==> short
    return Signal::Short;
}
