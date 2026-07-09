// ÉCHAFAUDAGE — CHECKPOINT FFM (étape ④ du TODO).
//
// Reproduit À L'IDENTIQUE le scénario de engine/tests/test_api.cpp :
// mêmes 400 bougies synthétiques, SMA 10/30, capital 10000, fee 10 bps.
// Si Java sort les MÊMES chiffres que le natif, la frontière est prouvée.
//
// Valeurs attendues (sorties par `make run-engine` / test_api) :
//   totalReturn% = 40.1293   numTrades = 11
//   equity[0]    = 10000.00  equity[399] = 14012.93
//   1er trade    : Long, entry 15718.85, exit 15482.28, return -1.51 %
//
// CONTRAT SUPPOSÉ d'EngineBridge (à implémenter — étape ③) :
//   public BacktestResponse runBacktest(double[] candlesFlat, int strategyId,
//                                       double[] params, double initialCapital,
//                                       double feeBps)
//   - candlesFlat : 6×n à plat [time, open, high, low, close, volume]
//   - lève une exception si le code retour C != 0
//   Si tu préfères une autre signature, adapte CE test en conséquence.

package com.baptiste.backtester.engine;

import com.baptiste.backtester.api.dto.BacktestResponse;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class EngineBridgeTest {

    /** Mêmes bougies que test_api.cpp : close = 15000 * (1 + 0.0006k + 0.05 sin(k/12)). */
    private static double[] syntheticCandles(int n) {
        double[] candles = new double[6 * n];
        long t0 = 1577836800L; // 2020-01-01
        for (int k = 0; k < n; k++) {
            double close = 15000.0 * (1.0 + 0.0006 * k + 0.05 * Math.sin(k / 12.0));
            candles[6 * k + 0] = t0 + (long) k * 86400;
            candles[6 * k + 1] = close;  // open
            candles[6 * k + 2] = close;  // high
            candles[6 * k + 3] = close;  // low
            candles[6 * k + 4] = close;  // close
            candles[6 * k + 5] = 1000.0; // volume
        }
        return candles;
    }

    @Test
    void memesChiffresQueLeMoteurNatif() throws Throwable {
        final int n = 400;
        EngineBridge bridge = new EngineBridge();

        BacktestResponse res = bridge.runBacktest(
                syntheticCandles(n),
                /* strategyId */ 0,          // SmaCrossover
                /* params     */ new double[] {10.0, 30.0},
                /* capital    */ 10000.0,
                /* feeBps     */ 10.0);

        // --- métriques (mêmes valeurs que test_api.cpp) ---
        assertEquals(40.1293, res.metrics().totalReturnPct(), 0.05, "totalReturn%");
        assertEquals(11, res.metrics().numTrades(), "numTrades");

        // --- equity curve : n points, bornes connues ---
        assertEquals(n, res.equity().size(), "taille de l'equity curve");
        assertEquals(10000.00, res.equity().get(0).equity(), 0.01, "equity[0]");
        assertEquals(14012.93, res.equity().get(n - 1).equity(), 0.5, "equity[399]");
        assertEquals(1577836800L, res.equity().get(0).time(), "time du 1er point");

        // --- trades : autant que numTrades, 1er trade connu ---
        assertEquals(11, res.trades().size(), "nombre de trades");
        assertEquals("LONG", res.trades().get(0).side().name(), "side du 1er trade");
        assertEquals(15718.85, res.trades().get(0).entryPrice(), 0.1, "entryPrice 1er trade");
        assertEquals(15482.28, res.trades().get(0).exitPrice(), 0.1, "exitPrice 1er trade");
        assertEquals(-1.51, res.trades().get(0).returnPct(), 0.05, "return% 1er trade");
    }
}
