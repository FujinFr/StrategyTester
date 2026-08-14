// def le prototype de la fct
#include "../include/engine_api.h"

#include <algorithm>
#include <cstddef>
#include <ctime>
#include <memory>
#include <vector>
#include "backtest.hpp"
#include "strategies/sma_crossover.hpp"
#include "strategies/strategy.hpp"
#include "types.hpp"

// appelle le backtest (0 si succes, sinn 1)
extern "C" int run_backtest(const double *candles, int n, int strategy_id,
        const double *params, int n_params, double *out_equity, double *out_trades,
        int max_trades, int *out_n_trades, double *out_metrics, double initialCapital, double fee)
{
    // si on a un nbr pas normal de bougies (ex: une bougie qui a pas le champ 'O' ==> erreur de API OU traitement de l'indo mal fait)
    if (n <= 0) {
        return 1;
    }

    // faire les candle (n = nombre de bougies, candles = [6 * n], avec les 6 indicateurs (TOHLCV))
    std::vector<st::Candle> candlesStructured = {};
    for(int i = 0; i < n; i+=1) {
        // les seconds (type: double) => en time_t
        time_t time = static_cast<time_t>(      candles[6 * i]);

        st::Candle candle = st::Candle{time, candles[6 * i+1], candles[6 * i+2], candles[6 * i+3], candles[6 * i+4], candles[6 * i+5]};
        candlesStructured.push_back(candle);
    }

    // applique les strats
    std::unique_ptr<st::Strategy> strat;
    switch (strategy_id) {
        // cas sma
        case 0:
            // cree le pointeur sur la strat (ici c SmaCrossover ==<> prend 'fast' et 'slow')
            strat = std::make_unique<st::SmaCrossover>(params[0], params[1]);
            break;
        default: // pas une strategie connue
            return 1;
    }
    // run la strat
    st::Result res = st::Backtest{}.run(candlesStructured, *strat, initialCapital, fee);

    // remplit les pointeurs pour donner le resultat
    std::copy(res.equity.begin(), res.equity.end(), out_equity);

    // uniquement les premiers trades, sur le max_trade demande 
    // (ex: 100 000 trades demandes et 200 000 recus ==> coupe pour avoir que les 100 000 premiers)
    const std::size_t maxTrades = max_trades > 0 ? static_cast<std::size_t>(max_trades) : 0;
    const std::size_t nTrades = std::min(maxTrades, res.trades.size());

    for (size_t i = 0; i < nTrades; i++) {
        out_trades[6 * i] = res.trades[i].side;
        out_trades[6 * i + 1] = res.trades[i].entryTime;
        out_trades[6 * i + 2] = res.trades[i].entryPrice;
        out_trades[6 * i + 3] = res.trades[i].exitTime;
        out_trades[6 * i + 4] = res.trades[i].exitPrice;
        out_trades[6 * i + 5] = (res.trades[i].side == 1) ? (res.trades[i].exitPrice - res.trades[i].entryPrice) / res.trades[i].entryPrice * 100
                                : (res.trades[i].side == 2) ? -(res.trades[i].exitPrice - res.trades[i].entryPrice) / res.trades[i].entryPrice * 100
                                : 0;
    }

    // le nombre de trades qu'on a traites
    *out_n_trades = static_cast<int>(nTrades);

    // mets les metrics a jour (les vrais resultats)
    out_metrics[0] = res.metrics.totalReturnPercent;
    out_metrics[1] = res.metrics.compoundAnnualGrowthRate * 100;
    out_metrics[2] = res.metrics.sharpe;
    out_metrics[3] = res.metrics.maxDDPercent;
    out_metrics[4] = res.metrics.winRatePercent;
    out_metrics[5] = res.metrics.profitFactor;
    out_metrics[6] = res.metrics.numOfTrades;
    out_metrics[7] = 0;

    // tout est bon si on est la ==> return que tt est bon
    return 0;
}
