package com.baptiste.backtester.api.dto;

/*
   `[0]totalReturn% · [1]cagr% · [2]sharpe · [3]maxDD% · [4]winRate% · [5]profitFactor · [6]numTrades
   ==> [7]réservé est retire
*/

public record MetricsDto(double totalReturnPct, double cagrPct, double sharpe, double maxDDPct, double winRatePct, double profitFactor, int numTrades) { }
