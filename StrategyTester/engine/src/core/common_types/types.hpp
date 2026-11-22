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
        double resultOfTrade; // combien on a fait sur ce trade, NET of entry and exit fees
        double entryNotional = 0.0; // |units| * entryPrice: base of the trade's return %
        double feesPaid = 0.0; // entry fee, then + exit fee when closed
    };

    // la structure qui garde les resultats concretement (plus-value, rendement...)
    struct Metrics
    {
        double totalReturnPercent;
        double compoundAnnualGrowthRate; // === taux de rendement moyen
        double sharpe; // savoir si les gains sont dus a de la technique OU du risque important
        double maxDDPercent; // plus grosse perte
        double winRatePercent;
        double profitFactor; // combien je gagne par euro perdu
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
