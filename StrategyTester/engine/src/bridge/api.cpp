// def le prototype de la fct
#include "engine_api.h"

#include <stdexcept>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <ctime>
#include <exception>
#include <iostream>
#include <memory>
#include <vector>
#include "core/backtest.hpp"
#include "strategies/sma_crossover/sma_crossover.hpp"
#include "strategies/strategy.hpp"
#include "core/common_types/types.hpp"

// appelle le backtest (0 si succes, sinn 1)
extern "C" int run_backtest(const double *candles, int n, int strategy_id,
                            const double *params, int n_params, double *out_equity, double *out_trades,
                            int max_trades, int *out_n_trades, double *out_metrics, double initialCapital, double fee)
{
    try {
        // si on a un nbr pas normal de bougies (ex: une bougie qui a pas le champ 'O' ==> erreur de API OU traitement de l'indo mal fait)
        if (n <= 0) {
            return ST_ERR_USER_VALUE_INCORRECT;
        }

        // Un capital nul ou negatif n'a pas de sens, et surtout : toutes les
        // metriques divisent par equity[0] (= initialCapital) -> NaN partout,
        // silencieusement. C'est un mauvais INPUT, pas une erreur de calcul.
        if (initialCapital <= 0.0) {
            return ST_ERR_USER_VALUE_INCORRECT;
        }

        // faire les candle (n = nombre de bougies, candles = [6 * n], avec les 6 indicateurs (TOHLCV))
        std::vector<st::Candle> candlesStructured = {};
        for(int i = 0; i < n; i+=1) {
            // les seconds (type: double) => en time_t
            time_t time = static_cast<time_t>(candles[6 * i]);

            st::Candle candle = st::Candle{time, candles[6 * i+1], candles[6 * i+2], candles[6 * i+3], candles[6 * i+4], candles[6 * i+5]};
            candlesStructured.push_back(candle);
        }

        // Les bougies DOIVENT etre triees par date croissante (c'est le contrat de
        // MarketDataService). Sinon `yearsPassed` devient negatif dans metrics.cpp
        // et le CAGR sort a -100 % pour une strategie gagnante, sans aucune erreur.
        // Rien ne le verifiait jusqu'ici.
        for (std::size_t i = 1; i < candlesStructured.size(); ++i) {
            if (candlesStructured[i].time < candlesStructured[i - 1].time) {
                return ST_ERR_USER_VALUE_INCORRECT;
            }
        }

        // applique les strats
        std::unique_ptr<st::Strategy> strat;
        switch (strategy_id) {
            // cas sma
            case 0:
                // si SMA n'a pas ses 2 arguments ==> erreur d'input de l'USER
                if (n_params < 2) return ST_ERR_USER_VALUE_INCORRECT;
                // cree le pointeur sur la strat (ici c SmaCrossover ==<> prend 'fast' et 'slow')
                strat = std::make_unique<st::SmaCrossover>(params[0], params[1]);
                break;
            default: // pas une strategie connue
                return ST_ERR_UNKNOWN_STRAT;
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

        // Toutes les metriques traversent la frontiere en double. Une valeur non
        // finie (NaN, inf) casse la serialisation JSON cote Java : rien d'aberrant
        // ne doit sortir d'ici.

        // compte le nombre de rades perdants ou gagnants (si resOfTrade > 0 || < 0)
        // permet d'ignorer que des gains de 0 (car le winRate sera = 0 sinn)
        std::size_t tradesDecisifs = 0;
        for (const st::Trade& t : res.trades) {
            if (t.resultOfTrade != 0.0) ++tradesDecisifs;
        }
        if (tradesDecisifs == 0) {
            res.metrics.winRatePercent = 0.0;
            res.metrics.profitFactor = 0.0;
        }

        //le Sharpe demande au moins 2 rendements, donc 3 bougies. En dessous la variance n'existe pas. Convention : 0.
        if (res.equity.size() < 3 && !std::isfinite(res.metrics.sharpe)) {
            res.metrics.sharpe = 0.0;
        }

        const double metricsToCheck[] = {
            res.metrics.totalReturnPercent,
            res.metrics.compoundAnnualGrowthRate,
            res.metrics.sharpe,
            res.metrics.maxDDPercent,
            res.metrics.winRatePercent,
            res.metrics.profitFactor,
            res.metrics.numOfTrades,
        };
        for (double valeur : metricsToCheck) {
            // si la valeur n'est pas finie (ex: infini)
            if (!std::isfinite(valeur)) {
                std::cerr << "metrique non finie produite par le moteur\n";
                return ST_ERR_PARAM_NOT_VALID;
            }
        }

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
        return ST_OK;

    } catch (const std::invalid_argument& e) {
        // erreur d'input de l'utilisateur
        std::cerr << e.what() << "\n";
        return ST_ERR_USER_VALUE_INCORRECT;
    }
    catch (const std::exception& e) {
        //erreur prevue
        std::cerr << e.what() << "\n";
        return ST_INTERNAL_ERROR;
    } catch (...) {
        // ewrreur pas prevue (erreur interne de logique)
        return ST_INTERNAL_ERROR;
    }

}
