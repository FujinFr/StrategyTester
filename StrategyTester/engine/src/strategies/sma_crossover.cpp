#include "./sma_crossover.hpp" // def du .h
#include "indicators/indicators.hpp" // pour la fonction sma()

#include <vector>

/*
BUT:
   savoir si on long ou on short pour ensuite voir ce qu'aurait fait l'algo/le gars qui achete

OPTI:
   pour pas calculer a chaque fois (perte de perfs car o(n)) => on stocke ds (fast/slow)Sum la somme
   des valeurs sur la periode donnee
*/

std::vector<double> getAllClosePricesOfCandles(const std::vector<st::Candle>& candles, int i) {

    std::vector<double> allClosePricesOfTheCandles;
    int len = 0;
    for (const st::Candle & candle : candles) {
        // si on est en dehors de ce qui nous interesse
        if (len++ >= i + 1)
            break;

        allClosePricesOfTheCandles.push_back(candle.closePrice);
    }

    return allClosePricesOfTheCandles;
}

st::Signal st::SmaCrossover::next(const std::vector<st::Candle>& candles, int i) const {

    // maj le fastSum pour ne pas calculer st::sma() a chaque fois
    if (i == fast - 1)
        fastSum = st::sma(getAllClosePricesOfCandles(candles, i), i, fast) * fast;
    else if (i >= fast)
        fastSum += candles[i].closePrice - candles[i - fast].closePrice;

    // pareil avec le slowSum
    if (i == slow - 1)
        slowSum = st::sma(getAllClosePricesOfCandles(candles, i), i, slow) * slow;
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
