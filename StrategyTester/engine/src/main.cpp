// ÉCHAFAUDAGE — CLI de démo du moteur (`make run-engine`).
// Rejoue SmaCrossover sur des bougies synthétiques en passant par la
// frontière C-ABI (run_backtest, tableaux à plat) : exactement le chemin
// que Java/FFM empruntera. Le cœur n'est pas touché.
//
// Usage : engine_cli [fast] [slow] [n_bougies]   (défaut : 10 30 400)

#include "engine_api.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <vector>

namespace {

const char* sideName(double side) {
    if (side == 1.0) return "Long";
    if (side == 2.0) return "Short";
    return "Flat";
}

} // namespace

int main(int argc, char** argv) {
    const double fast = argc > 1 ? std::atof(argv[1]) : 10.0;
    const double slow = argc > 2 ? std::atof(argv[2]) : 30.0;
    const int n = argc > 3 ? std::atoi(argv[3]) : 400;

    // candles à plat : 6*n = [time, open, high, low, close, volume]
    std::vector<double> candles(6 * n);
    std::time_t t0 = 1577836800; // 2020-01-01
    for (int k = 0; k < n; ++k) {
        double close = 15000.0 * (1.0 + 0.0006 * k + 0.05 * std::sin(k / 12.0));
        candles[6 * k + 0] = static_cast<double>(t0 + static_cast<std::time_t>(k) * 86400);
        candles[6 * k + 1] = close;  // open
        candles[6 * k + 2] = close;  // high
        candles[6 * k + 3] = close;  // low
        candles[6 * k + 4] = close;  // close
        candles[6 * k + 5] = 1000.0; // volume
    }

    double params[2] = {fast, slow};
    const double initialCapital = 10000.0;
    const double feeBps = 10.0;
    const int strategy_id = 0; // SmaCrossover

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

    std::printf("==== engine_cli : SMA %g/%g, %d bougies, capital %.0f, fee %.0f bps ====\n",
                fast, slow, n, initialCapital, feeBps);
    std::printf("  return code   : %d  (%s)\n", rc, rc == 0 ? "OK" : "ERREUR");
    if (rc != 0) return rc;

    std::printf("  totalReturn%%  : %12.4f\n", out_metrics[0]);
    std::printf("  cagr%%         : %12.4f\n", out_metrics[1]);
    std::printf("  sharpe         : %12.4f\n", out_metrics[2]);
    std::printf("  maxDD%%        : %12.4f\n", out_metrics[3]);
    std::printf("  winRate%%      : %12.4f\n", out_metrics[4]);
    std::printf("  profitFactor   : %12.4f\n", out_metrics[5]);
    std::printf("  numTrades      : %12.0f\n", out_metrics[6]);
    std::printf("\n  equity[0]=%.2f  ->  equity[%d]=%.2f   (%d trades)\n",
                out_equity[0], n - 1, out_equity[n - 1], out_n_trades);

    std::printf("\n  5 premiers trades :\n");
    std::printf("  side  | entryPrice |  exitPrice | return%%\n");
    int shown = out_n_trades < 5 ? out_n_trades : 5;
    for (int i = 0; i < shown; ++i) {
        std::printf("  %-5s | %10.2f | %10.2f | %8.2f\n",
                    sideName(out_trades[6 * i + 0]),
                    out_trades[6 * i + 2],
                    out_trades[6 * i + 4],
                    out_trades[6 * i + 5]);
    }
    return 0;
}
