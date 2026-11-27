/*
Traduciton des types c++ ==> java ==> en typescript
*/

//int strategyId, double[] params, double initialCapital, double feeBps, long beginTime, long endTime
export interface BacktestRequest {
  coin: string,
  strategyId: number,
  params: number[],
  initialCapital: number,
  feeBps: number,
  beginTime: number,
  endTime: number
};

// double totalReturnPct, double cagrPct, double sharpe, double maxDDPct, double winRatePct, double profitFactor, int numTrades
export interface MetricsDto {
  totalReturnPct: number,
  cagrPct: number,
  sharpe: number,
  maxDDPct: number,
  winRatePct: number,
  profitFactor: number,
  numTrades: number
};

//long time, double equity
export interface EquityPoint {
  time: number,
  equity: number
}

//     public enum Side { 
//        LONG,
//        SHORT,
//        FLAT
//    };
export type Side = "LONG" | "SHORT" | "FLAT";
// Side side, long entryTime, double entryPrice, long exitTime, double exitPrice, double returnPct
export interface TradeDto {
  side: Side,
  entryTime: number,
  entryPrice: number,
  exitTime: number,
  exitPrice: number,
  returnPct: number
};

// MetricsDto metrics, List<EquityPoint> equity, List<TradeDto> trades
export interface BacktestResponse {
  metrics: MetricsDto,
  equity: EquityPoint[],
  trades: TradeDto[]
};

