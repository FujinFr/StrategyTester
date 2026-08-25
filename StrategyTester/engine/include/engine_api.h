/*
   Definit les staandarts pour al fonction aui linke le C++, et le Java
   ==> ABI en C pour def la syntax utilisee
*/
#ifndef ENGINE_API_H
 /* Codes de retour de run_backtest.
      Source de verite du contrat : toute valeur ajoutee ici doit etre
      repercutee dans EngineBridge.java (regle des types miroirs). */
   enum {
       ST_OK = 0, // tout est bon ==> le backtest est OK
       ST_ERR_USER_VALUE_INCORRECT = 1, // le user a mis input impossible
       ST_ERR_UNKNOWN_STRAT = 2, // la strategie utilisee est pas connue
       ST_ERR_PARAM_NOT_VALID = 3, // une valeur incoherente produite de notre cote
       ST_INTERNAL_ERROR = 4 // ttes les erreurs internes autres (serveur amrche pas...)
   };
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

