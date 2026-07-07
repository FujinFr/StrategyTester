package com.baptiste.backtester.api.dto;
/*
   `BacktestRequest.java` — record : ce que le front enverra (strategyId, params,
   initialCapital, feeBps, bornes de dates).
*/
public record BacktestRequest(int strategyId, double[] params, double initialCapital, double feeBps, long beginTime, long endTime) { }
