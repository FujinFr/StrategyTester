import { useState } from "react";
import type { BacktestRequest, MarketFieldsValue } from "../types";
import MarketFields from "./MarketFields";
import { defaultMarketFields, toMarketRequest } from "../utils/market";

type Props = {
  onRun: (request: BacktestRequest) => void,
  /** A run is in flight: Submit is disabled (no double backtest). */
  loading?: boolean
}

// Voie A: the market fields (shared with Voie B) + the predefined strategy and its params
export default function StrategyForm({ onRun, loading = false }: Props) {

  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [params, setParams] = useState<string>("");
  const [strategyId, setStrategyId] = useState<string>("");

  const handleSubmissionOfParams = () => {
    // params: every number typed, in order (e.g. "10, 30")
    const paramsNumbers = params.trim().match(/\d+\.?\d*/g) ?? [];
    onRun({
      ...toMarketRequest(market),
      strategyId: Number(strategyId),
      params: paramsNumbers.map(Number),
    });
  }

  return (
    <>
      <div className="card">
        <MarketFields value={market} onChange={setMarket} />

        {/* le strategyId */}
        <label>
          Strategy ID:
          <input id="strategyId" type="number" value={strategyId} onChange={(e) => setStrategyId(e.target.value)} />
        </label>

        {/* params */}
        <label>
          Params:
          <input id="params" type="text" value={params} onChange={(e) => setParams(e.target.value)} />
        </label>

        {/* Le boutton pour valider les params */}
        <button onClick={handleSubmissionOfParams} disabled={loading}>Submit</button>

      </div>
    </>
  );
}
