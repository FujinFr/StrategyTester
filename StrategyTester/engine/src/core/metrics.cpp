// le header
#include "core/metrics.hpp"

#include <numeric>
#include <cmath>
#include <algorithm>
#include <ctime>

// equity = les differents nveaux du wallet
void st::makeMetrics(st::Metrics &metrics, const std::vector<double> &equity, const std::vector<st::Candle> &candles, const std::vector<st::Trade> trades) {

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
    // tous les trades perdants
    std::vector<double> loosingTrades;
    for(const auto& trade : trades) {
        if(trade.resultOfTrade > 0) {
            winningTrades.push_back(std::fabs(trade.resultOfTrade));
        }
        else if(trade.resultOfTrade < 0) {
            loosingTrades.push_back(std::fabs(trade.resultOfTrade));
        }
    }

    double totalWon = std::accumulate(winningTrades.begin(), winningTrades.end(), 0.00);
    double absoluteTotalLost = std::fabs(std::accumulate(loosingTrades.begin(), loosingTrades.end(), 0.00));

    // CAGR = (valInitiale / valfinale)**(1 / anneesPassees) - 1
    double rewardIndicator = equity[lastPriceIndex] / equity[0];
    double yearsPassed = difftime(candles.back().time, candles.front().time) / (double)(365.25 * 24 * 3600);

    // si moins d'un an entre les 2
    if (yearsPassed == 0.00)
        metrics.compoundAnnualGrowthRate = 0.00;
    else
        metrics.compoundAnnualGrowthRate = std::pow(rewardIndicator, 1 / (double)yearsPassed) - 1;

    // number of trades
    metrics.numOfTrades = trades.size();

    // Profit Factor = cbn je gagne par euro perdu
    if (absoluteTotalLost == 0.00)
        absoluteTotalLost = 1;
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
        // crypto: marche ouvert 24/7 => 365 periodes (bougies daily) par an, pas 252
        constexpr double periodsPerYear = 365.0;
        metrics.sharpe = (average - (0.03 / periodsPerYear)) / deltaAverageReturnByYear * std::sqrt(periodsPerYear);
    }

    // total return percent = pourcent brut gagne
    metrics.totalReturnPercent = (equity[equity.size() - 1] - equity[0]) / equity[0] * 100;
}

