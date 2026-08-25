package com.baptiste.backtester.engine;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Verifie que chaque code de retour natif remonte en exception TYPEE jusqu'a l'appelant. */
class EngineErrorCodesTest {

    private final EngineBridge bridge = new EngineBridge();

    private static double[] candles(int n) {
        double[] plat = new double[6 * n];
        for (int k = 0; k < n; k++) {
            double prix = 100.0 + k;
            plat[6 * k] = 1577836800.0 + k * 86400.0;
            plat[6 * k + 1] = prix;
            plat[6 * k + 2] = prix;
            plat[6 * k + 3] = prix;
            plat[6 * k + 4] = prix;
            plat[6 * k + 5] = 1000.0;
        }
        return plat;
    }

    @Test
    @DisplayName("cas nominal : aucune exception, metriques finies")
    void casNominal() {
        var reponse = bridge.runBacktest(candles(400), 0, new double[] {10, 30}, 10000.0, 10.0);
        assertTrue(Double.isFinite(reponse.metrics().totalReturnPct()));
        assertTrue(Double.isFinite(reponse.metrics().sharpe()));
    }

    @Test
    @DisplayName("fast = 0 -> InvalidUserValueException (rc 1), pas un RuntimeException generique")
    void fastNul() {
        var e = assertThrows(EngineException.class,
                () -> bridge.runBacktest(candles(50), 0, new double[] {0, 30}, 10000.0, 10.0));
        assertInstanceOf(InvalidUserValueException.class, e);
        assertEquals(EngineException.ST_ERR_USER_VALUE_INCORRECT, e.code());
    }

    @Test
    @DisplayName("capital = 0 -> InvalidUserValueException (rc 1)")
    void capitalNul() {
        var e = assertThrows(EngineException.class,
                () -> bridge.runBacktest(candles(50), 0, new double[] {10, 30}, 0.0, 10.0));
        assertInstanceOf(InvalidUserValueException.class, e);
    }

    @Test
    @DisplayName("strategy_id inconnu -> UnknownStrategyException (rc 2)")
    void strategieInconnue() {
        var e = assertThrows(EngineException.class,
                () -> bridge.runBacktest(candles(50), 9, new double[] {10, 30}, 10000.0, 10.0));
        assertInstanceOf(UnknownStrategyException.class, e);
        assertEquals(EngineException.ST_ERR_UNKNOWN_STRAT, e.code());
    }

    @Test
    @DisplayName("params vide -> InvalidUserValueException (rc 1)")
    void paramsVides() {
        var e = assertThrows(EngineException.class,
                () -> bridge.runBacktest(candles(50), 0, new double[] {}, 10000.0, 10.0));
        assertInstanceOf(InvalidUserValueException.class, e);
    }

    @Test
    @DisplayName("bougies non triees -> InvalidUserValueException (rc 1)")
    void bougiesNonTriees() {
        double[] plat = candles(50);
        for (int k = 0; k < 50; k++) {
            plat[6 * k] = 1577836800.0 - k * 86400.0; // a rebours
        }
        assertInstanceOf(InvalidUserValueException.class,
                assertThrows(EngineException.class,
                        () -> bridge.runBacktest(plat, 0, new double[] {10, 30}, 10000.0, 10.0)));
    }

    @Test
    @DisplayName("longueur non multiple de 6 -> refuse avant meme d'atteindre le natif")
    void longueurInvalide() {
        assertThrows(IllegalArgumentException.class,
                () -> bridge.runBacktest(new double[] {1, 2, 3}, 0, new double[] {10, 30}, 10000.0, 10.0));
    }
}
