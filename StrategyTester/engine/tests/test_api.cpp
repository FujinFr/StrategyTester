// ÉCHAFAUDAGE — test de la frontière C-ABI run_backtest (pas du cœur).
// Reproduit ce que fera Java/FFM : tout à plat en double[], un seul appel,
// puis relecture des buffers de sortie. Aucune structure C++ ne traverse.

#include "../include/engine_api.h"

#include <cmath>
#include <cstdio>
#include <ctime>
#include <vector>

namespace {

const char* sideName(double side) {
    if (side == 1.0) return "Long";
    if (side == 2.0) return "Short";
    return "Flat";
}

} // namespace

int main() {
    const int n = 400;

    // candles à plat : 6*n = [time, open, high, low, close, volume] par bougie
    std::vector<double> candles(6 * n);
    std::time_t t0 = 1577836800; // 2020-01-01 approx
    for (int k = 0; k < n; ++k) {
        double close = 15000.0 * (1.0 + 0.0006 * k + 0.05 * std::sin(k / 12.0));
        candles[6 * k + 0] = static_cast<double>(t0 + static_cast<std::time_t>(k) * 86400);
        candles[6 * k + 1] = close; // open
        candles[6 * k + 2] = close; // high
        candles[6 * k + 3] = close; // low
        candles[6 * k + 4] = close; // close
        candles[6 * k + 5] = 1000.0; // volume
    }

    // config
    double params[2] = {10.0, 30.0}; // fast, slow
    double initialCapital = 10000.0;
    double feeBps = 10.0;
    int strategy_id = 0; // SmaCrossover

    // buffers de SORTIE (alloués ici, comme Java les allouerait)
    const int max_trades = 1000;
    std::vector<double> out_equity(n);
    std::vector<double> out_trades(6 * max_trades);
    int out_n_trades = 0;
    double out_metrics[8] = {0};

    int rc = run_backtest(candles.data(), n, strategy_id,
                          params, 2,
                          out_equity.data(), out_trades.data(), max_trades,
                          &out_n_trades, out_metrics,
                          initialCapital, feeBps);

    std::printf("==== run_backtest via C-ABI (SMA 10/30, capital 10000, fee 10bps, %d bougies) ====\n", n);
    std::printf("  return code    : %d  (%s)\n", rc, rc == 0 ? "OK" : "ERREUR");
    if (rc != 0) return rc;

    std::printf("  out_metrics[0] totalReturn%% : %12.4f\n", out_metrics[0]);
    std::printf("  out_metrics[1] cagr%%        : %12.4f\n", out_metrics[1]);
    std::printf("  out_metrics[2] sharpe        : %12.4f\n", out_metrics[2]);
    std::printf("  out_metrics[3] maxDD%%       : %12.4f\n", out_metrics[3]);
    std::printf("  out_metrics[4] winRate%%     : %12.4f\n", out_metrics[4]);
    std::printf("  out_metrics[5] profitFactor  : %12.4f\n", out_metrics[5]);
    std::printf("  out_metrics[6] numTrades     : %12.0f\n", out_metrics[6]);
    std::printf("  out_metrics[7] reserved      : %12.4f\n", out_metrics[7]);

    std::printf("\n  out_n_trades = %d\n", out_n_trades);
    std::printf("  equity[0]=%.2f  equity[%d]=%.2f\n", out_equity[0], n - 1, out_equity[n - 1]);

    std::printf("\n  4 premiers trades (relus depuis out_trades à plat) :\n");
    std::printf("  side  | entryPrice |  exitPrice |  result\n");
    int shown = out_n_trades < 4 ? out_n_trades : 4;
    for (int i = 0; i < shown; ++i) {
        std::printf("  %-5s | %10.2f | %10.2f | %8.2f\n",
                    sideName(out_trades[6 * i + 0]),
                    out_trades[6 * i + 2],
                    out_trades[6 * i + 4],
                    out_trades[6 * i + 5]);
    }

    return 0;
}
