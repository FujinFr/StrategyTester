#include "./backtest.hpp"
#include <algorithm>
#include <cstddef>
#include <cstdlib>
#include <ctime>
#include "strategies/strategy.hpp"
#include "types.hpp"
#include <cmath>
#include <numeric>
#include <optional>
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
        metrics.sharpe = (average - (0.03 / 252)) / deltaAverageReturnByYear * std::sqrt(252);
    }

    // total return percent = pourcent brut gagne
    metrics.totalReturnPercent = (equity[equity.size() - 1] - equity[0]) / equity[0] * 100;
}

st::Result st::Backtest::run(const std::vector<Candle>& candles,
        const Strategy& strat, double initialCapital, double feeBps) {

    double fee = feeBps / 10000;
    double units = 0.0;

    st::Result res;
    std::vector<double> equity; // comment les prix evoluent
    std::vector<Trade> trades; // tous les trades (1 trade = 1 bougie)
    Metrics metrics; // les resultats a la fin

    // le dernier trade qui est a save
    std::optional<st::Trade> lastTrade;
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

        // si le lastTrade existe pas, on dit au'on est en Flat
        if (static_cast<double>(signalOfCandle) != lastTrade.value_or(st::Trade{.side=0.00}).side) {
            // si la direction a change (short==> long, long ==> short, long ==> flat....)

            // on fais varier le capital avec ce qu'on mise
            initialCapital -= entry * price + (fee * std::abs(entry * price));
            // le nbr d'actions du trade avant, pour pouvoir calculer le resultOfTrade
            double saveUnitsOfPreviousTrade = units;
            units = targetUnits;

            if (lastTrade) {
                // si on avait un trade avant ==> on le cloture et le push_back

                lastTrade->exitTime = candle.time;
                lastTrade->exitPrice = candle.closePrice;
                // le resultat sur le total de la position prise
                if (lastTrade->side == 2 || lastTrade->side == 1) // si short OU long (unist gere le signe)
                    lastTrade->resultOfTrade = (lastTrade->exitPrice - lastTrade->entryPrice) * saveUnitsOfPreviousTrade;

                // ajoute le trade, car il est fini
                trades.push_back(*lastTrade);

                // detruit le trade, car ds ts les cas on a fini avec
                lastTrade = std::nullopt;

                // si on a un flat, on arrete le trade, et on ne cree pas car FLAT
                if (signalOfCandle == st::Signal::Flat)
                {
                    equity.push_back(initialCapital + units * price);
                    continue;
                }
            }

            // comment la bougie etait
            double side = (signalOfCandle == st::Signal::Short) ? 2
                : (signalOfCandle == st::Signal::Long) ? 1
                : 0;
            double entryPrice = candle.closePrice;
            std::time_t entryTime = candle.time;

            lastTrade = st::Trade{.side=side, .entryTime=entryTime, .entryPrice=entryPrice};
        }

        equity.push_back(initialCapital + units * price);
    }

    // si y'a un dernier trade pas close
    if (lastTrade) {
        // si on avait un trade avant ==> on le cloture et le push_back

        lastTrade->exitTime = candles[candles.size() - 1].time;
        lastTrade->exitPrice = candles[candles.size() - 1].closePrice;
        // le resultat sur le total de la position prise
        if (lastTrade->side == 2 || lastTrade->side == 1) // si short OU long (units gere le signe)
            lastTrade->resultOfTrade = (lastTrade->exitPrice - lastTrade->entryPrice) * units;

        trades.push_back(*lastTrade);
    }

    // faire les metrics (== resultat de l'operation)
    makeMetrics(metrics, equity, candles, trades);

    // assigner tt au res
    res.equity = equity;
    res.trades = trades;
    res.metrics = metrics;

    return res;
}

