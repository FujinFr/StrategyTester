import { useState } from "react";
import type { BacktestRequest } from "../types";

type CallbackFunctionVariadic = (arg: BacktestRequest) => void;

type Props = {
  onRun: CallbackFunctionVariadic
}

export default function StrategyForm({ onRun }: Props) {

  const [endTime, setEndTime] = useState<string>(new Date().toLocaleDateString("fr-CA", {year:"numeric", month: "2-digit", day:"2-digit"}));
  const [beginTime, setBeginTime] = useState<string>("1970-01-01");
  const [coin, setCoin] = useState<string>("BTC");
  const [params, setParams] = useState<string>("");
  const [strategyId, setStrategyId] = useState<string>("");
  const [initialCapital, setInitialCapital] = useState<string>("");
  const [feeBps, setFeeBps] = useState<string>("");

  const handleSetEndTime = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEndTime(e.target.value);
  }

  const handleSetBeginTime = (e: React.ChangeEvent<HTMLInputElement>) => {
    setBeginTime(e.target.value);
  }

  const handleSetStrategyId = (e: React.ChangeEvent<HTMLInputElement>) => {
    setStrategyId(e.target.value)
  }

  const handleSetInitialCapital = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInitialCapital(e.target.value)
  }

  const handleSetFeeBps = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFeeBps(e.target.value)
  }

  const handleSetParams = (e: React.ChangeEvent<HTMLInputElement>) => {
    setParams(e.target.value);
  }

  const handleSubmissionOfParams = () => {
    // renvoie les parametres renseignes dans el formulaire (tous sous forme de string A CHANGEr en fct du type de l'attribut)
    const backtestRequest: BacktestRequest = {} as BacktestRequest;

    // actif Hyperliquid
    backtestRequest.coin = coin.trim();

    // params
    const paramsNumbers = params.trim().match(/\d+\.?\d*/g);
    if (paramsNumbers) backtestRequest.params = paramsNumbers.map((param: string) => Number(param.trim()));
  //fees
    backtestRequest.feeBps = Number(feeBps);
    // capital de depart
    backtestRequest.initialCapital = Number(initialCapital);
    // la startegy choisie
    backtestRequest.strategyId = Number(strategyId);
    // jor de fin
    backtestRequest.endTime = new Date(endTime).getTime() / 1000;
    // jour de debut
    backtestRequest.beginTime = new Date(beginTime).getTime() / 1000;

    // fais le backtest
    onRun(backtestRequest);
  }

  return (
    <>
      <div className="card">
        {/* le temps */}
        <label>
          Begin Time:
          <input id="beginTime" type="date" value={beginTime} onChange={handleSetBeginTime} />
        </label>
        <label>
          End Time:
          <input id="endTime" type="date" value={endTime} onChange={handleSetEndTime} />
        </label>

        {/* l'actif (perp Hyperliquid) */}
        <label>
          Coin:
          <input id="coin" type="text" value={coin} onChange={(e) => setCoin(e.target.value)} />
        </label>

        {/* le strategyId */}
        <label>
          Strategy ID:
          <input id="strategyId" type="number" value={strategyId} onChange={handleSetStrategyId} />
        </label>

        {/* le initialCapital */}
        <label>
          Initial Capital:
          <input id="initialCapital" type="number" value={initialCapital} onChange={handleSetInitialCapital} />
        </label>

        {/* fees */}
        <label>
          Fee BPS:
          <input id="feeBps" type="number" value={feeBps} onChange={handleSetFeeBps} />
        </label>

        {/* params */}
        <label>
          Params:
          <input id="params" type="text" value={params.toString()} onChange={handleSetParams} />
        </label>

        {/* Le boutton pour valider les params */}
        <button onClick={handleSubmissionOfParams}>Submit</button>

      </div>
    </>
  );
}
