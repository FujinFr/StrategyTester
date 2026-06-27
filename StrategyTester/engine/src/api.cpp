#include <algorithm>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
#include "backtest.hpp"
#include "indicators.hpp"
#include "strategies/sma_crossover.hpp"
#include "strategies/strategy.hpp"
#include "types.hpp"

// appelle le backtest (0 si succes, sinn 1)
int run_backtest(const double *candles, int n, int strategy_id,
        const double *params, int n_params, double *out_equity, double *out_trades,
        int max_trades, int *out_n_trades, double *out_metrics, double initialCapital, double fee)
{
    // si on a un nbr pas normal de bougies (ex: une bougie qui a pas le champ 'O' ==> erreur de API OU traitement de l'indo mal fait)
    if (n <= 0 || n % 6 != 0) {
        throw std::invalid_argument("in engine/src/api.cc -- n = {" + std::to_string(n) + "} has missing information, be sure API sent enough information");
        return 1;
    }

    // faire les candle (n = nombre de bougies, candles = [6 * n], avec les 6 indicateurs (TOHLCV))
    std::vector<st::Candle> candlesStructured = {};
    for(int i = 0; i < n; i++) {
        // les seconds (type: double) => en time_t
        time_t time = std::chrono::system_clock::to_time_t(std::chrono::system_clock::time_point(
                    std::chrono::duration_cast<std::chrono::seconds>(std::chrono::duration<double>(candles[i]))
                    ));

        st::Candle candle = st::Candle{time, candles[i+1], candles[i+2], candles[i+3], candles[i+4], candles[i+5]};
        candlesStructured.push_back(candle);
    }

    // applique les strats
    std::unique_ptr<st::Strategy> strat;
    switch (strategy_id) {
        // cas sma
        case 0:
            // cree le pointeur sur la strat (ici c SmaCrossover ==<> prend 'fast' et 'slow')
            strat = std::make_unique<st::SmaCrossover>(st::SmaCrossover(params[0], params[1]));
    }
    // run la strat
    st::Result res = st::Backtest{}.run(candlesStructured, *strat, initialCapital, fee);

    // remplit les pointeurs pour donner le resultat
    out_equity = &res.equity[0];

    res.trades.resize(max_trades * 6);
    res.trades.shrink_to_fit();
    std::copy(res.trades.begin(), res.trades.end(), out_trades);

    *out_n_trades = std::fmin(res.trades.size(), max_trades);

    out_metrics[0] = res.metrics.totalReturnPercent;
    out_metrics[1] = res.metrics.compoundAnnualGrowthRate;
    out_metrics[2] = res.metrics.sharpe;
    out_metrics[3] = res.metrics.maxDDPercent;
    out_metrics[4] = res.metrics.winRatePercent;
    out_metrics[5] = res.metrics.profitFactor;
    out_metrics[6] = res.metrics.numOfTrades;

    // tout est bon si on est la ==> return que tt est bon
    return 0;
}
