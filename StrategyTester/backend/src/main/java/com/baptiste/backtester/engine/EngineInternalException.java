package com.baptiste.backtester.engine;

/** rc = 4 (ou echec de l'appel natif lui-meme) : panne interne, l'utilisateur n'y peut rien. */
public class EngineInternalException extends EngineException {
    public EngineInternalException(String message) {
        super(ST_INTERNAL_ERROR, message);
    }

    public EngineInternalException(String message, Throwable cause) {
        super(ST_INTERNAL_ERROR, message, cause);
    }
}
