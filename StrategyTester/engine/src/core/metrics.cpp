// le header
#include "core/metrics.hpp"

#include <numeric>
#include <cmath>
#include <algorithm>
#include <ctime>

// equity = les differents nveaux du wallet
void st::makeMetrics(st::Metrics &metrics, const std::vector<double> &equity, const std::vector<st::Candle> &candles, const std::vector<st::Trade> &trades) {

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
    // No losing trade: the ratio is undefined. Convention 0 (decision 22/11/2026),
    // never "divide by 1", which returned the gain in currency (scale-dependent).
    metrics.profitFactor = (absoluteTotalLost == 0.00) ? 0.00 : (totalWon / absoluteTotalLost);

    // max draw down = cbn j'ai perdu au max (%)
    // each drop is measured against the peak that PRECEDED it (not the final
    // peak: 100 -> 50 -> 1000 is a 50 % drawdown, not 5 %)
    double mddRatio = 0.00;
    double maxSoFar = equity[0];
    for (const double resOfcandle : equity)
    {
        maxSoFar = std::max(maxSoFar, resOfcandle);
        if (maxSoFar > 0.00)
            mddRatio = std::max(mddRatio, (maxSoFar - resOfcandle) / maxSoFar);
    }
    metrics.maxDDPercent = mddRatio * 100;

    // win rate = cbn gagnes vs cbn perdus
    // no decisive trade (none, or all exactly 0): convention 0, like the profit factor
    const std::size_t decisiveTrades = winningTrades.size() + loosingTrades.size();
    metrics.winRatePercent = decisiveTrades == 0 ? 0.00 : winningTrades.size() * 100.0 / decisiveTrades;

    // calcule le risque lie = (rendement - taux sans risque 3 %/an) / volatilite, annualise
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
        // crypto: market open 24/7 => 365 days a year (not 252); periods follow the candle spacing
        const double periods = st::periodsPerYear(candles);
        metrics.sharpe = (average - (0.03 / periods)) / deltaAverageReturnByYear * std::sqrt(periods);
    }

    // total return percent = pourcent brut gagne
    metrics.totalReturnPercent = (equity[equity.size() - 1] - equity[0]) / equity[0] * 100;
}

double st::periodsPerYear(const std::vector<st::Candle>& candles) {
    constexpr double secondsPerYear = 365.0 * 24 * 3600;
    constexpr double dailyPeriods = 365.0;
    std::vector<double> gaps;
    gaps.reserve(candles.size());
    for (std::size_t i = 1; i < candles.size(); ++i) {
        const double gap = difftime(candles[i].time, candles[i - 1].time);
        if (gap > 0.0) gaps.push_back(gap);
    }
    if (gaps.empty()) return dailyPeriods;
    // lower median: O(n), and an even count picks a real gap rather than an average of two
    const auto middle = gaps.begin() + static_cast<std::ptrdiff_t>((gaps.size() - 1) / 2);
    std::nth_element(gaps.begin(), middle, gaps.end());
    return secondsPerYear / *middle;
}
