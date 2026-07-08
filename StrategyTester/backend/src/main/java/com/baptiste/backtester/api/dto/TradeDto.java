package com.baptiste.backtester.api.dto;

public record TradeDto(Side side, long entryTime, double entryPrice, long exitTime, double exitPrice, double returnPct) { 
    public enum Side { 
        LONG,
        SHORT,
        FLAT
    };
}
