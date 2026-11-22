/*
   Definit les staandarts pour al fonction aui linke le C++, et le Java
   ==> ABI en C pour def la syntax utilisee
*/
#ifndef ENGINE_API_H
#define ENGINE_API_H
 /* Codes de retour de run_backtest.
      Source de verite du contrat : toute valeur ajoutee ici doit etre
      repercutee dans backend/src/engine/interfaces/engine.interface.ts
      et common/filters/api-exception.filter.ts (regle des types miroirs). */
   enum {
       ST_OK = 0, // tout est bon ==> le backtest est OK
       ST_ERR_USER_VALUE_INCORRECT = 1, // le user a mis input impossible
       ST_ERR_UNKNOWN_STRAT = 2, // la strategie utilisee est pas connue
       ST_ERR_PARAM_NOT_VALID = 3, // une valeur incoherente produite de notre cote
       ST_INTERNAL_ERROR = 4, // ttes les erreurs internes autres (serveur amrche pas...)
       ST_ERR_INVALID_RULE = 5 // contract v2: the rule JSON is malformed or unsupported (message in out_error)
   };


/* Contract v2 (Voie B): same buffers as run_backtest, but the strategy is a rule
   JSON (schema/strategy-rule.schema.json, UTF-8, NUL-terminated) instead of
   strategy_id + params. On any non-zero code, out_error receives a NUL-terminated
   message (truncated to error_cap - 1 bytes), e.g. "long.left.period: must be in
   [1, 5000], got 0" -- what the NestJS repair loop sends back to the local AI.
   On success out_error is set to "" . out_error may be NULL (error_cap is then
   ignored). Messages are UTF-8 and never cut inside a multibyte character. */
#ifdef __cplusplus // for c++
extern "C" int run_backtest(const double* candles, int n, int strategy_id,
                 const double* params, int n_params,
                 double* out_equity, double* out_trades, int max_trades,
                 int* out_n_trades, double* out_metrics
                 , double initialCapital, double fee);
extern "C" int run_backtest_rule(const double* candles, int n, const char* rule_json,
                      double* out_equity, double* out_trades, int max_trades,
                      int* out_n_trades, double* out_metrics,
                      double initialCapital, double fee,
                      char* out_error, int error_cap);
#else // for C
int run_backtest(const double* candles, int n, int strategy_id,
                 const double* params, int n_params,
                 double* out_equity, double* out_trades, int max_trades,
                 int* out_n_trades, double* out_metrics
                 , double initialCapital, double fee);
int run_backtest_rule(const double* candles, int n, const char* rule_json,
                      double* out_equity, double* out_trades, int max_trades,
                      int* out_n_trades, double* out_metrics,
                      double initialCapital, double fee,
                      char* out_error, int error_cap);
#endif
#endif // !ENGINE_API_H

