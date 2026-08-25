package com.baptiste.backtester.engine;

/** Base de toutes les erreurs remontees par le moteur natif : porte le code de retour de run_backtest. */
public abstract class EngineException extends RuntimeException {

    /*
     * Miroir de l'enum de engine/include/engine_api.h.
     * Regle des types miroirs : toute valeur ajoutee la-bas doit l'etre ici.
     */
    public static final int ST_OK = 0;
    public static final int ST_ERR_USER_VALUE_INCORRECT = 1;
    public static final int ST_ERR_UNKNOWN_STRAT = 2;
    public static final int ST_ERR_PARAM_NOT_VALID = 3;
    public static final int ST_INTERNAL_ERROR = 4;

    private final int code;

    protected EngineException(int code, String message) {
        super(message);
        this.code = code;
    }

    protected EngineException(int code, String message, Throwable cause) {
        super(message, cause);
        this.code = code;
    }

    /** Le code de retour brut renvoye par run_backtest. */
    public int code() {
        return code;
    }

    /** Traduit un code de retour natif non nul en exception typee. */
    public static EngineException forCode(int code) {
        return switch (code) {
            case ST_ERR_USER_VALUE_INCORRECT -> new InvalidUserValueException(
                    "valeur fournie au moteur invalide (bougies, capital, periodes ou nombre de parametres)");
            case ST_ERR_UNKNOWN_STRAT -> new UnknownStrategyException(
                    "strategy_id inconnu du moteur");
            case ST_ERR_PARAM_NOT_VALID -> new EngineComputationException(
                    "le moteur a produit une metrique non finie (NaN ou infini)");
            case ST_INTERNAL_ERROR -> new EngineInternalException(
                    "erreur interne du moteur natif");
            default -> new EngineInternalException(
                    "code de retour inconnu du moteur : " + code);
        };
    }
}
