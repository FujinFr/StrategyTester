package com.baptiste.backtester.api;

import com.baptiste.backtester.api.dto.BacktestRequest;
import com.baptiste.backtester.api.dto.BacktestResponse;
import com.baptiste.backtester.data.MarketDataService;
import com.baptiste.backtester.engine.EngineBridge;

import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * BacktestController

 JSON ==> désérialisé (auto par Jackson) ==> BacktestRequest req

 public record BacktestRequest(int strategyId, double[] params, double initialCapital, double feeBps, long beginTime, long endTime) { }

 */
@RestController
@RequestMapping("/api")
@CrossOrigin("http://localhost:5173") // autorise le fornt a nous appeler
public class BacktestController {

    private final MarketDataService marketDataService;
    private final EngineBridge engineBridge;

    public BacktestController(MarketDataService marketDataService, EngineBridge engineBridge) {
        this.engineBridge = engineBridge;
        this.marketDataService = marketDataService;
    }

    @PostMapping("/backtest")
    public BacktestResponse runBacktest(@RequestBody BacktestRequest req) {
        // on fait els candles
        double[] candlesFlat = marketDataService.getCandles(req.beginTime(), req.endTime());
        // on lance le backtest avec les parametres de la requete (automatiquement traduit par Spring)
        return engineBridge.runBacktest(candlesFlat,
            req.strategyId(),
            req.params(),
            req.initialCapital(),
            req.feeBps()
        );
    }
}
