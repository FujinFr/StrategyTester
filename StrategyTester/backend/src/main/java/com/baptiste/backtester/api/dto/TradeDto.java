package com.baptiste.backtester.api.dto;

enum Side { 
    LONG,
    SHORT,
    FLAT
};

public record TradeDto(Side side, long entryTime, double entryPrice, long exitTime, double exitPrice, double returnPct) { }
