// def le prototype de la fct
#include "engine_api.h"

#include <stdexcept>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstring>
#include <ctime>
#include <exception>
#include <iostream>
#include <memory>
#include <string>
#include <vector>
#include "core/backtest.hpp"
#include "rules/parser/rule_parser.hpp"

#include <nlohmann/json.hpp>
#include "rules/rule_strategy.hpp"
#include "strategies/sma_crossover/sma_crossover.hpp"
#include "strategies/strategy.hpp"
#include "core/common_types/types.hpp"

/*
   Both entry points share the marshalling; only the strategy construction differs
   (the Voie B seam of CLAUDE.md):

     run_backtest       ─┐                       ┌─ switch strategy_id → SmaCrossover…
                         ├─ runGuarded ─ build ──┤
     run_backtest_rule  ─┘   toCandles           └─ parseRule → RuleStrategy
                             Backtest::run
                             writeResult
*/

namespace {

    // the outputs of both entry points, allocated by the caller (NestJS through koffi)
    struct Outputs {
        double *equity;
        double *trades;
        int maxTrades;
        int *nTrades;
        double *metrics;
    };

    // strategy_id unknown to run_backtest
    struct UnknownStrategyError : std::runtime_error {
        using std::runtime_error::runtime_error;
    };

    // the rule JSON is malformed or unsupported (parser), distinct from a bad input value
    struct InvalidRuleError : std::invalid_argument {
        using std::invalid_argument::invalid_argument;
    };

    // copies `message` into the caller's buffer, NUL-terminated and truncated to fit
    void writeError(char *out, int cap, const std::string &message) {
        if (out == nullptr || cap <= 0) {
            return;
        }
        std::size_t n = std::min(message.size(), static_cast<std::size_t>(cap) - 1);
        // never cut inside a UTF-8 sequence (continuation bytes are 10xxxxxx)
        while (n > 0 && n < message.size() && (static_cast<unsigned char>(message[n]) & 0xC0) == 0x80) {
            --n;
        }
        std::memcpy(out, message.data(), n);
        out[n] = '\0';
    }

    // faire les candle (n = nombre de bougies, candles = [6 * n], avec les 6 indicateurs (TOHLCV))
    std::vector<st::Candle> toCandles(const double *candles, int n) {
        std::vector<st::Candle> candlesStructured;
        candlesStructured.reserve(static_cast<std::size_t>(n));
        for (int i = 0; i < n; i += 1) {
            // les seconds (type: double) => en time_t
            // size_t: 6 * i in int overflows past n = 357 913 941
            const double *bar = candles + 6 * static_cast<std::size_t>(i);
            // a NaN/inf field is UB once cast to time_t, and a price <= 0 divides
            // by zero in the backtest (units = equity / price): refuse the input
            for (int f = 0; f < 6; ++f) {
                if (!std::isfinite(bar[f])) {
                    throw std::invalid_argument("candle " + std::to_string(i) + ": non-finite field " + std::to_string(f));
                }
            }
            if (bar[1] <= 0.0 || bar[2] <= 0.0 || bar[3] <= 0.0 || bar[4] <= 0.0 || bar[5] < 0.0) {
                throw std::invalid_argument("candle " + std::to_string(i) + ": prices must be > 0 and volume >= 0");
            }
            // finite is not enough: 1e300 cast to time_t is UB too (4e12 s ~ year 128 000)
            if (bar[0] < 0.0 || bar[0] > 4e12) {
                throw std::invalid_argument("candle " + std::to_string(i) + ": time out of range");
            }
            const time_t time = static_cast<time_t>(bar[0]);
            candlesStructured.push_back(st::Candle{time, bar[1], bar[2], bar[3], bar[4], bar[5]});
        }

        // Les bougies DOIVENT etre triees par date croissante (c'est le contrat de
        // MarketDataService). Sinon `yearsPassed` devient negatif dans metrics.cpp
        // et le CAGR sort a -100 % pour une strategie gagnante, sans aucune erreur.
        for (std::size_t i = 1; i < candlesStructured.size(); ++i) {
            if (candlesStructured[i].time < candlesStructured[i - 1].time) {
                throw std::invalid_argument("candles must be sorted by increasing time (bar "
                                            + std::to_string(i) + ")");
            }
        }
        return candlesStructured;
    }

    // a strategy period sent as a double: integer in [1, 5000], else invalid_argument
    // (a double outside int range is UB once converted, and 10.7 was silently 10)
    int periodParam(double value, const char *name) {
        if (!std::isfinite(value) || value != std::trunc(value) || value < 1.0 || value > 5000.0) {
            throw std::invalid_argument(std::string(name) + " must be an integer in [1, 5000]");
        }
        return static_cast<int>(value);
    }

    // fills the caller's buffers; returns ST_OK or ST_ERR_PARAM_NOT_VALID
    int writeResult(st::Result &res, std::size_t expectedBars, const Outputs &out, std::string &error) {
        // out_equity holds exactly n doubles: never write more (heap overflow in Node)
        if (res.equity.size() != expectedBars) {
            error = "engine produced " + std::to_string(res.equity.size()) + " equity points for "
                  + std::to_string(expectedBars) + " candles";
            return ST_INTERNAL_ERROR;
        }
        // remplit les pointeurs pour donner le resultat
        std::copy(res.equity.begin(), res.equity.end(), out.equity);

        // uniquement les premiers trades, sur le max_trade demande
        // (ex: 100 000 trades demandes et 200 000 recus ==> coupe pour avoir que les 100 000 premiers)
        const std::size_t maxTrades = out.maxTrades > 0 ? static_cast<std::size_t>(out.maxTrades) : 0;
        const std::size_t nTrades = std::min(maxTrades, res.trades.size());

        for (size_t i = 0; i < nTrades; i++) {
            out.trades[6 * i] = res.trades[i].side;
            out.trades[6 * i + 1] = res.trades[i].entryTime;
            out.trades[6 * i + 2] = res.trades[i].entryPrice;
            out.trades[6 * i + 3] = res.trades[i].exitTime;
            out.trades[6 * i + 4] = res.trades[i].exitPrice;
            // return % of the trade, NET of its fees (same base as the equity curve)
            out.trades[6 * i + 5] = res.trades[i].entryNotional > 0.0
                ? res.trades[i].resultOfTrade / res.trades[i].entryNotional * 100
                : 0;
        }

        // le nombre de trades qu'on a traites
        *out.nTrades = static_cast<int>(nTrades);

        // Toutes les metriques traversent la frontiere en double. Une valeur non
        // finie (NaN, inf) casse la serialisation JSON cote backend : rien d'aberrant
        // ne doit sortir d'ici.

        // le Sharpe demande au moins 2 rendements, donc 3 bougies. En dessous la variance n'existe pas. Convention : 0.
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
                error = "non-finite metric produced by the engine";
                return ST_ERR_PARAM_NOT_VALID;
            }
        }

        // mets les metrics a jour (les vrais resultats)
        out.metrics[0] = res.metrics.totalReturnPercent;
        out.metrics[1] = res.metrics.compoundAnnualGrowthRate * 100;
        out.metrics[2] = res.metrics.sharpe;
        out.metrics[3] = res.metrics.maxDDPercent;
        out.metrics[4] = res.metrics.winRatePercent;
        out.metrics[5] = res.metrics.profitFactor;
        out.metrics[6] = res.metrics.numOfTrades;
        out.metrics[7] = 0;
        return ST_OK;
    }

    // validates, builds the strategy, runs the backtest, writes the outputs;
    // every exception becomes a code (+ a message in `error`), never crosses koffi
    template <typename Builder>
    int runGuardedImpl(const double *candles, int n, double initialCapital, double fee, const Outputs &out,
                       const Builder &build, std::string &error) {
        try {
            if (candles == nullptr || out.equity == nullptr || out.trades == nullptr || out.nTrades == nullptr
                || out.metrics == nullptr) {
                error = "null buffer pointer";
                return ST_ERR_USER_VALUE_INCORRECT;
            }

            // si on a un nbr pas normal de bougies (ex: une bougie qui a pas le champ 'O' ==> erreur de API OU traitement de l'indo mal fait)
            if (n <= 0) {
                error = "n must be > 0";
                return ST_ERR_USER_VALUE_INCORRECT;
            }

            // Un capital nul ou negatif n'a pas de sens, et surtout : toutes les
            // metriques divisent par equity[0] (= initialCapital) -> NaN partout,
            // silencieusement. C'est un mauvais INPUT, pas une erreur de calcul.
            if (initialCapital <= 0.0) {
                error = "initialCapital must be > 0";
                return ST_ERR_USER_VALUE_INCORRECT;
            }

            const std::vector<st::Candle> candlesStructured = toCandles(candles, n);
            const std::unique_ptr<st::Strategy> strat = build(candlesStructured);

            // run la strat
            st::Result res = st::Backtest{}.run(candlesStructured, *strat, initialCapital, fee);
            return writeResult(res, candlesStructured.size(), out, error);

        } catch (const UnknownStrategyError &e) {
            error = e.what();
            return ST_ERR_UNKNOWN_STRAT;
        } catch (const InvalidRuleError &e) {
            error = e.what();
            return ST_ERR_INVALID_RULE;
        } catch (const std::invalid_argument &e) {
            // erreur d'input de l'utilisateur
            error = e.what();
            return ST_ERR_USER_VALUE_INCORRECT;
        } catch (const std::exception &e) {
            // erreur prevue
            error = e.what();
            return ST_INTERNAL_ERROR;
        } catch (...) {
            // ewrreur pas prevue (erreur interne de logique)
            error = "unknown internal error";
            return ST_INTERNAL_ERROR;
        }
    }

    // last barrier: even a bad_alloc thrown while copying a message inside a
    // handler above must not cross extern "C" (std::terminate would kill Node)
    template <typename Builder>
    int runGuarded(const double *candles, int n, double initialCapital, double fee, const Outputs &out,
                   const Builder &build, std::string &error) noexcept {
        try {
            return runGuardedImpl(candles, n, initialCapital, fee, out, build, error);
        } catch (...) {
            return ST_INTERNAL_ERROR;
        }
    }

} // namespace

// appelle le backtest (0 si succes, sinn un code ST_*) — Voie A
extern "C" int run_backtest(const double *candles, int n, int strategy_id,
                            const double *params, int n_params, double *out_equity, double *out_trades,
                            int max_trades, int *out_n_trades, double *out_metrics, double initialCapital, double fee)
{
    const Outputs out{out_equity, out_trades, max_trades, out_n_trades, out_metrics};
    std::string error;
    const int code = runGuarded(candles, n, initialCapital, fee, out,
        [&](const std::vector<st::Candle> &) -> std::unique_ptr<st::Strategy> {
            // applique les strats
            switch (strategy_id) {
                // cas sma
                case 0:
                    // si SMA n'a pas ses 2 arguments ==> erreur d'input de l'USER
                    if (n_params < 2 || params == nullptr) throw std::invalid_argument("SmaCrossover needs 2 params (fast, slow)");
                    // cree le pointeur sur la strat (ici c SmaCrossover ==<> prend 'fast' et 'slow')
                    return std::make_unique<st::SmaCrossover>(periodParam(params[0], "fast"), periodParam(params[1], "slow"));
                default: // pas une strategie connue
                    throw UnknownStrategyError("unknown strategy_id " + std::to_string(strategy_id));
            }
        },
        error);
    if (code != ST_OK) std::cerr << error << "\n";
    return code;
}

// contract v2 — Voie B: the strategy is a rule JSON parsed into an AST
extern "C" int run_backtest_rule(const double *candles, int n, const char *rule_json,
                                 double *out_equity, double *out_trades, int max_trades,
                                 int *out_n_trades, double *out_metrics,
                                 double initialCapital, double fee,
                                 char *out_error, int error_cap)
{
    const Outputs out{out_equity, out_trades, max_trades, out_n_trades, out_metrics};
    std::string error;
    const int code = runGuarded(candles, n, initialCapital, fee, out,
        [&](const std::vector<st::Candle> &candlesStructured) -> std::unique_ptr<st::Strategy> {
            if (rule_json == nullptr) throw InvalidRuleError("$: rule_json is null");
            st::ParsedRule rule;
            try {
                rule = st::parseRule(rule_json);
            } catch (const std::invalid_argument &e) {
                throw InvalidRuleError(e.what());
            } catch (const nlohmann::json::exception &e) {
                // a JSON accessor surprise is still a bad rule, not a server fault
                throw InvalidRuleError(std::string("$: ") + e.what());
            }
            // a lookback longer than the candles stays an input error (code 1), with its message
            return std::make_unique<st::RuleStrategy>(std::move(rule.longRule), std::move(rule.shortRule),
                                                      candlesStructured);
        },
        error);
    writeError(out_error, error_cap, error); // empty on success → writes "\0"
    return code;
}
