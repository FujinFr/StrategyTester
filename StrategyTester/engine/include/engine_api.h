/*
   Definit les staandarts pour al fonction aui linke le C++, et le Java
   ==> ABI en C pour def la syntax utilisee
*/
#ifndef ENGINE_API_H
#define ENGINE_API_H

#ifdef __cplusplus // for c++
extern "C" int run_backtest(const double* candles, int n, int strategy_id,
                 const double* params, int n_params,
                 double* out_equity, double* out_trades, int max_trades,
                 int* out_n_trades, double* out_metrics
                 , double initialCapital, double fee);
#else // for C
int run_backtest(const double* candles, int n, int strategy_id,
                 const double* params, int n_params,
                 double* out_equity, double* out_trades, int max_trades,
                 int* out_n_trades, double* out_metrics
                 , double initialCapital, double fee);
#endif
#endif // !ENGINE_API_H

