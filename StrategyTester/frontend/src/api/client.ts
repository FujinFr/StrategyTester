import type { BacktestRequest, BacktestResponse } from "../types";

export async function runBacktest(backtestRequest: BacktestRequest) : Promise<BacktestResponse>  {

  const mesEntetes = new Headers();
  // definit les headers comme du JSON
  mesEntetes.append("Content-Type", "application/json");

  // appelle notre API REST pour faire le backend Java
  const response = await fetch("http://localhost:8080/api/backtest", {
    method: "POST",
    headers: mesEntetes,
    body: JSON.stringify(backtestRequest)
  }
  );

  if (!response.ok) {
    throw new Error(`Backtest request failed:\n error:${await response.text()}\n status:${response.status} -- frontend-api-client.ts`);
  }

  return await response.json();

}
