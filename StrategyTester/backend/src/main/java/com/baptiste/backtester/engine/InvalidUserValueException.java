package com.baptiste.backtester.engine;

/** rc = 1 : l'utilisateur (ou l'appelant) a fourni une valeur impossible — a traduire en HTTP 400. */
public class InvalidUserValueException extends EngineException {
    public InvalidUserValueException(String message) {
        super(ST_ERR_USER_VALUE_INCORRECT, message);
    }
}
