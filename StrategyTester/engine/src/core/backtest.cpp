// le header
#include "core/backtest.hpp"
// pour makeMetrics()
#include "core/metrics.hpp"

#include <cstddef>
#include <cstdlib>
#include <ctime>
#include "strategies/strategy.hpp"
#include "core/common_types/types.hpp"
#include <cmath>
#include <optional>
#include <vector>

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
    std::optional<st::Signal> pendingSignal;
    // pour ttes les bougies
    for (std::size_t i = 0; i < candles.size(); i++) {

        // la bougie analysee
        st::Candle candle = candles[i];

        st::Signal signalOfCandle = pendingSignal.value_or(st::Signal::Flat);
        double currentEquity = initialCapital + units * candle.openPrice;

        double price = candle.openPrice;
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
                lastTrade->exitPrice = candle.openPrice;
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
                    equity.push_back(initialCapital + units * candle.closePrice);
                    pendingSignal = strat.next(candles, i);
                    continue;
                }
            }

            // comment la bougie etait
            double side = (signalOfCandle == st::Signal::Short) ? 2
                : (signalOfCandle == st::Signal::Long) ? 1
                : 0;
            double entryPrice = candle.openPrice;
            std::time_t entryTime = candle.time;

            lastTrade = st::Trade{.side=side, .entryTime=entryTime, .entryPrice=entryPrice};
        }

        equity.push_back(initialCapital + units * candle.closePrice);
        // calcule pour chaque strategie son evelotion ==> ex (pour sma): long si evolue plus que la tendance SINN short
        pendingSignal = strat.next(candles, i);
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

