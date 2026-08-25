package com.baptiste.backtester.engine;

/** rc = 3 : l'entree etait valide mais un calcul du moteur a produit une valeur aberrante (NaN, infini). */
public class EngineComputationException extends EngineException {
    public EngineComputationException(String message) {
        super(ST_ERR_PARAM_NOT_VALID, message);
    }
}
