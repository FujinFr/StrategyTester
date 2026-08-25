package com.baptiste.backtester.engine;

import java.lang.foreign.Arena;
import java.lang.foreign.MemorySegment;
import java.lang.foreign.ValueLayout;
import java.lang.invoke.MethodHandle;
import java.util.ArrayList;
import java.util.List;

import com.baptiste.backtester.api.dto.BacktestResponse;
import com.baptiste.backtester.api.dto.EquityPoint;
import com.baptiste.backtester.api.dto.MetricsDto;
import com.baptiste.backtester.api.dto.TradeDto;
import com.baptiste.backtester.api.dto.TradeDto.Side;

import org.springframework.stereotype.Component;

/**
  EngineBridge ==> lance le backtest et traite les resulatst pour avoir un format comrehensible

  runBacktest(double[] candlesFlat, int strategyId, double[] params, double initialCapital, double feeBps) => BacktestResponse

Allouer : candles 6×n, params, out_equity n, out_trades 6×max_trades,
out_n_trades (1 int), out_metrics 8.

fct appelle (en c++):
extern "C" int run_backtest(const double* candles, int n, int strategy_id,
const double* params, int n_params,
double* out_equity, double* out_trades, int max_trades,
int* out_n_trades, double* out_metrics
, double initialCapital, double fee);


lance le run_backtest
*/
@Component
public class EngineBridge {

    // pour run run_backtest en c++
    private static final MethodHandle mhRunBacktest = NativeEngine.runBacktest;

    // la fonction qu'on lancera pour chaque appel
    public BacktestResponse runBacktest(double[] candlesFlat, int strategyId, double[] params, double initialCapital, double feeBps)  {

        if(candlesFlat.length % 6 != 0) {
            throw new IllegalArgumentException("length of candles is not % 6");
        }

        // va vire que pendant l'instance de ce scope (car ofConfined == fin du scope)
        try (Arena arena = Arena.ofConfined()) {

            // le nombre de bougies
            int n = (candlesFlat.length <= 0) ? 0 : candlesFlat.length / 6;

            /* memoire pour les resultats de l'appel de la fonction (a allouer pour qu'ils soient bien save) */
            MemorySegment memoryForMetrics = arena.allocate(ValueLayout.JAVA_DOUBLE, 8);
            MemorySegment memoryForNTrades = arena.allocate(ValueLayout.JAVA_INT, 1);
            MemorySegment memoryForTrades = arena.allocate(ValueLayout.JAVA_DOUBLE, 6 * (n/2));
            MemorySegment memoryForEquity = arena.allocate(ValueLayout.JAVA_DOUBLE, n);

            // memoire pour les double[] en parametres ==> compris par c++ 
            MemorySegment newCandlesFlat = arena.allocateFrom(ValueLayout.JAVA_DOUBLE, candlesFlat);
            MemorySegment newParams = arena.allocateFrom(ValueLayout.JAVA_DOUBLE, params);

            // MethodHandle.invoke declare `throws Throwable` : c'est la SEULE
            // chose ici qui l'exige. On l'entoure au plus serre, sinon le catch
            // avalerait aussi les exceptions typees levees juste apres.
            int rc;
            try {
                rc = (int) mhRunBacktest.invoke(newCandlesFlat,
                n,
                strategyId,
                newParams,
                params.length,
                memoryForEquity,
                memoryForTrades,
                n / 2,
                memoryForNTrades,
                memoryForMetrics,
                initialCapital,
                feeBps
                );
            } catch (Throwable t) {
                throw new EngineInternalException("l'appel natif run_backtest a echoue", t);
            }

            // Hors de tout catch : ces exceptions typees remontent telles quelles
            // jusqu'au controller, qui pourra les mapper en 400 ou 500.
            if (rc != EngineException.ST_OK) {
                throw EngineException.forCode(rc);
            }

            /* attribut les valeurs du resultat */
            // le nombre de trades
            int numberOfTrades = memoryForNTrades.getAtIndex(ValueLayout.JAVA_INT, 0);

            // public record EquityPoint(long time, double equity) ==> sizeof(DOUBLE) = suzeof(LONG) = 8
            List<EquityPoint> equity = new ArrayList<>();
            int sizeOfEquity = memoryForEquity.toArray(ValueLayout.JAVA_DOUBLE).length;
            for (int i = 0; i < sizeOfEquity; i++) {
                equity.add(new EquityPoint(
                (long)candlesFlat[6 * i],
                    memoryForEquity.getAtIndex(ValueLayout.JAVA_DOUBLE, i)
                )
                );
            }

            // public record MetricsDto(double totalReturnPct, double cagrPct, double sharpe, double maxDDPct, double winRatePct, double profitFactor, int numTrades)
            MetricsDto metrics = new MetricsDto(
                memoryForMetrics.getAtIndex(ValueLayout.JAVA_DOUBLE, 0),
                memoryForMetrics.getAtIndex(ValueLayout.JAVA_DOUBLE, 1),
                memoryForMetrics.getAtIndex(ValueLayout.JAVA_DOUBLE, 2),
                memoryForMetrics.getAtIndex(ValueLayout.JAVA_DOUBLE, 3),
                memoryForMetrics.getAtIndex(ValueLayout.JAVA_DOUBLE, 4),
                memoryForMetrics.getAtIndex(ValueLayout.JAVA_DOUBLE, 5),
            (int) memoryForMetrics.getAtIndex(ValueLayout.JAVA_DOUBLE, 6)
            );

            // public record TradeDto(Side side, long entryTime, double entryPrice, long exitTime, double exitPrice, double returnPct)
            List<TradeDto> trades = new ArrayList<>();
            for (int i = 0; i < numberOfTrades; i++) {
                int sideInInt = (int) memoryForTrades.getAtIndex(ValueLayout.JAVA_DOUBLE, (6 * i));
                TradeDto.Side side = (sideInInt == 1) ? Side.LONG
                : (sideInInt == 2) ? Side.SHORT
                : Side.FLAT;

                trades.add(new TradeDto(
                    side,
                (long) memoryForTrades.getAtIndex(ValueLayout.JAVA_DOUBLE, (6 * i) + 1),
                    memoryForTrades.getAtIndex(ValueLayout.JAVA_DOUBLE, (6 * i) + 2),
                (long) memoryForTrades.getAtIndex(ValueLayout.JAVA_DOUBLE, (6 * i) + 3),
                    memoryForTrades.getAtIndex(ValueLayout.JAVA_DOUBLE, (6 * i) + 4),
                    memoryForTrades.getAtIndex(ValueLayout.JAVA_DOUBLE, (6 * i) + 5)
                )
                );
            }

            // construuit et return la reponse du backtest
            return new BacktestResponse(metrics, equity, trades);
        }
    }
}
