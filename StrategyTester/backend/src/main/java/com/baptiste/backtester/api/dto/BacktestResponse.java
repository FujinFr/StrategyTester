package com.baptiste.backtester.api.dto;
import java.util.*;

public record BacktestResponse(MetricsDto metrics, List<EquityPoint> equity, List<TradeDto> trades) { }
