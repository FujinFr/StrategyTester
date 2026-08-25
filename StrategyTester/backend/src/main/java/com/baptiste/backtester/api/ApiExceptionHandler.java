package com.baptiste.backtester.api;

import com.baptiste.backtester.engine.EngineException;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * Traduit les exceptions du moteur en reponses HTTP (RFC 9457 / ProblemDetail).
 * Couvre TOUS les controllers, pas seulement BacktestController.
 *
 * A mapper : InvalidUserValueException · UnknownStrategyException
 *            EngineComputationException · EngineInternalException
 *            (+ IllegalArgumentException levee par EngineBridge)
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    @ExceptionHandler(IllegalArgumentException.class)
    public ProblemDetail IllegalArgumentExceptionProblem(IllegalArgumentException e) { 
        // error 400
        ProblemDetail pb = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
        pb.setProperty("engineCode", -1);
        return pb;
    }

    @ExceptionHandler(EngineException.class)
    public ProblemDetail EngineExceptionProblem(EngineException e) {

        ProblemDetail pb = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());

        switch (e.code()) {
            case EngineException.ST_ERR_USER_VALUE_INCORRECT: // erreur 400
                pb.setProperty("engineCode", e.code());
                break;
            case EngineException.ST_ERR_UNKNOWN_STRAT, // erreur 500
            EngineException.ST_ERR_PARAM_NOT_VALID,
            EngineException.ST_INTERNAL_ERROR:
                pb = ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
                pb.setProperty("engineCode", e.code());
                break;
            default:
                pb = ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR, "Unknown error code -- ApiExceptionHandler");
                pb.setProperty("engineCode", e.code());
                break;
        }

        return pb;
    }
}
