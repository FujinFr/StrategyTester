package com.baptiste.backtester.engine;

/** rc = 2 : le strategy_id demande n'existe pas dans le switch du moteur. */
public class UnknownStrategyException extends EngineException {
    public UnknownStrategyException(String message) {
        super(ST_ERR_UNKNOWN_STRAT, message);
    }
}
