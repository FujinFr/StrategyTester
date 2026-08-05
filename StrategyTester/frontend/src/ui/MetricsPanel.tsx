import type { MetricsDto } from "../types";

type metricsType = {
  resultMetrics: MetricsDto
}

// affiche les metrics
export default  function MetricsPanel( {resultMetrics}: metricsType ) {
  return (
    <>
      <div className="showResultsInner">

        <div className="showTotalReturnPct"> Total return percent:
          {resultMetrics.totalReturnPct.toFixed(2)} %
        </div>

        <div className="showNumTrades"> Number of trades:
          {resultMetrics.numTrades}
        </div>

        <div className="showProfitFactor"> Profit Factor:
          {resultMetrics.profitFactor.toFixed(2)}
        </div>

        <div className="showWinTradePct"> Winning trades percent: 
          {resultMetrics.winRatePct.toFixed(2)} %
        </div>

        <div className="showMaxDDPct"> Max draw down percent: 
          {resultMetrics.maxDDPct.toFixed(2)} %
        </div>

        <div className="showCAGR"> Compound annual growth rate:
          {resultMetrics.cagrPct.toFixed(2)}
        </div>

        <div className="showSharpeRatio"> Sharpe ratio:
          {resultMetrics.sharpe.toFixed(2)}
        </div>

      </div>
    </>
  )
}
