#include "./backtest.hpp"
#include <algorithm>
#include <cstddef>
#include <cstdlib>
#include <ctime>
#include <iterator>
#include <memory>
#include "strategies/strategy.hpp"
#include "types.hpp"
#include <cmath>
#include <numeric>
#include <vector>

// equity = les differents nveaux du wallet
void makeMetrics(st::Metrics& metrics, const std::vector<double>& equity, const std::vector<st::Candle>& candles, const std::vector<st::Trade> trades) {

    int lastPriceIndex = equity.size() - 1;

    // vecteur avec value > 0 ==> gain | value < 0 ==> perte
    // SUR TOUTES LES BOUGIES, pas que sur les positions prises
    std::vector<double> returns;
    for(std::size_t i = 0; i < equity.size() - 1; i++)
    {
        returns.push_back(equity[i + 1] / equity[i] - 1);
    }

    // tous les trades gagnants
    std::vector<double> winningTrades;
    std::copy_if(trades.begin(), trades.end(), std::back_inserter(winningTrades)  , [](double result) {
            return result > 0;
            });

    // tous les trades perdants
    std::vector<double> loosingTrades;
    std::copy_if(trades.begin(), trades.end(), std::back_inserter(loosingTrades)  , [](double result) {
            return result < 0;
            });

    double totalWon = std::accumulate(winningTrades.begin(), winningTrades.end(), 0.00);
    double absoluteTotalLost = std::fabs(std::accumulate(loosingTrades.begin(), loosingTrades.end(), 0.00));

    // CAGR = (valInitiale / valfinale)**(1 / anneesPassees) - 1
    double rewardIndicator = equity[lastPriceIndex] / equity[0];
    struct std::tm firstTime = *std::localtime(&candles[0].time);
    struct std::tm lastTime = *std::localtime(&candles[candles.size() - 1].time);
    double yearsPassed = lastTime.tm_year - firstTime.tm_year;

    metrics.compoundAnnualGrowthRate = std::pow(rewardIndicator, 1 / (double)yearsPassed) - 1;

    // number of trades
    metrics.numOfTrades = candles.size();

    // Profit Factor = cbn je gagne par euro perdu
    metrics.profitFactor = (totalWon / absoluteTotalLost);

    // max draw down = cbn j'ai perdu au max (%)
    double mdd = 0.00;
    double maxSoFar = equity[0];
    for (const double resOfcandle : equity)
    {
        mdd = std::max(mdd, maxSoFar - resOfcandle);
        maxSoFar = std::max(maxSoFar, resOfcandle);
    }
    metrics.maxDDPercent = (mdd / maxSoFar) * 100;

    // win rate = cbn gagnes vs cbn perdus
    metrics.winRatePercent = winningTrades.size() / (double)(loosingTrades.size() + winningTrades.size()) * 100;

    // calcule le risque lie = (CAGR - 2%) / volatiliteAnnuelle
    double average = std::accumulate(returns.begin(), returns.end(), 0.00) / returns.size();
    double temp = 0.00;
    for (const double& value : returns) {
        temp += std::pow(value - average, 2);
    }
    double variance = temp / (returns.size() - 1);
    if (variance == 0.00) {
        metrics.sharpe = 0.00;
    }
    else {
        double deltaAverageReturnByYear = std::sqrt(variance);
        metrics.sharpe = (metrics.compoundAnnualGrowthRate - 0.03) / deltaAverageReturnByYear * std::sqrt(252);
    }

    // total return percent = pourcent brut gagne
    metrics.totalReturnPercent = (equity[equity.size() - 1] - equity[0]) / equity[0] * 100;
}

double calculateResultOfTrade(const std::vector<st::Candle>& candles, std::size_t& i, double openPrice, st::Signal signal) {
    
    double res = 0.00;
    bool request = (signal == st::Signal::Short) ? candles[i].openPrice > candles[i].closePrice
                    : (signal == st::Signal::Long) ? candles[i].openPrice < candles[i].closePrice
                    : false;

    // LONG: du tant que ca monte, on augmente le gain, et l'index
    // SHORT: du tant que ca baisse, on baisse le gain, et on monte l'index
    while (request) {
        request = (signal == st::Signal::Short) ? candles[i].openPrice > candles[i].closePrice
                    : (signal == st::Signal::Long) ? candles[i].openPrice < candles[i].closePrice
                    : false;
        res += std::fabs(candles[i].openPrice - candles[i].closePrice);
        i++;
    }

    return res;
}

st::Result st::Backtest::run(const std::vector<Candle>& candles,
        const Strategy& strat, double initialCapital, double feeBps) {

    double fee = feeBps / 10000;
    double units = 0.0;

    st::Result res;
    std::vector<double> equity; // comment les prix evoluent
    std::vector<Trade> trades; // tous les trades (1 trade = 1 bougie)
    Metrics metrics; // les resultats a la fin

    // pour ttes les bougies
    for (std::size_t i = 0; i < candles.size(); i++) {

        // la bougie analysee
        st::Candle candle = candles[i];

        // calcule pour chaque strategie son evelotion ==> long si evolue plus que la tendance SINN short
        st::Signal signalOfCandle = strat.next(candles, i);

        double price = candles[i].closePrice;
        double currentEquity = initialCapital + units * price;

        // si signal == long ==> un nbr d'actions target SINN SI short ==> autre target SINN flat ==> 0.00 (on ne mise pas)
        double targetUnits = (signalOfCandle == st::Signal::Long) ? currentEquity / price
                                : (signalOfCandle == st::Signal::Short) ? - currentEquity / price
                                : 0.00;

        double entry = targetUnits - units;
        // si on ne veut pas flat ==> assez de bougies avant
        if (entry != 0) {
            initialCapital -= entry * price + (fee * std::abs(entry * price));
            units = targetUnits;

            // creation du trade selon la bougie
            st::Trade trade;
            // comment la bougie etait
            trade.side = (signalOfCandle == st::Signal::Short) ? 2
                         : (signalOfCandle == st::Signal::Long) ? 1
                         : 0;
            trade.entryPrice = candle.openPrice;
            trade.entryTime = candle.time;
            trade.exitPrice = candle.closePrice;
            trade.exitTime = candle.time;

            // le resultat sur le total de la position prise
            trade.resultOfTrade = calculateResultOfTrade(candles, i, candle.openPrice, signalOfCandle);

            // ajoute ce trade a la liste
            trades.push_back(trade);
        }

        equity.push_back(initialCapital + units * price);
    }

    // faire les metrics (== resultat de l'operation)
    makeMetrics(metrics, equity, candles, trades);

    // assigner tt au res
    res.equity = equity;
    res.trades = trades;
    res.metrics = metrics;

    return res;
}

