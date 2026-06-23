#pragma once

#include <ctime>
#include <vector>

namespace st {

    // the candles on the chart
    struct Candle {
        std::time_t time;
        double openPrice;
        double highest;
        double lowest;
        double closePrice;
        double volume;
    };

    // eiither to buy or sell or do nothing
    enum class Signal{
        Flat,
        Long,
        Short
    };

    // le resultat du trade
    struct Trade {
        double side; // si on est en SHORT, LONG, Flat... Short = 2, Long = 1, Flat = 0
        std::time_t entryTime;
        double entryPrice;
        std::time_t exitTime;
        double exitPrice;
        double resultOfTrade;
    };

    // la structure qui garde les resultats concretement (plus-value, rendement...)
    struct Metrics
    {
        double totalReturnPercent;
        double compoundAnnualGrowthRate; // === taux de rendement moyen
        double sharpe;
        double maxDDPercent;
        double winRatePercent;
        double profitFactor;
        double numOfTrades;
        double reserved;
    };

    // the result on the index
    struct Result {
        // les 'logs' des trades
        std::vector<double> equity; // comment l'argent a bouge
        std::vector<Trade> trades; // tous les trades (1 trade = 1 bougie)

        // le resultat chiffre
        Metrics metrics;
    };
}
