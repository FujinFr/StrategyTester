import type { TradeDto } from "../types"

/*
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
*/

type tradeTableInputType = {
  trades: TradeDto[]
}

// affiche la liste des trades
export default function TradeTable( { trades }: tradeTableInputType ) {

  // liste tous les items
  const listItems = trades.map(trade =>
    <tr key={trade.entryTime} id={String(trade.entryTime)}>

      <td><b>Side: {trade.side}</b></td>
      <td>Entry time: {String(new Date(trade.entryTime * 1000))}</td>
      <td>Exit time: {String(new Date(trade.exitTime * 1000))}</td>
      <td>Entry price: {trade.entryPrice}</td>
      <td>Exit price: {trade.exitPrice}</td>
      <td><b>Return percent of the trade: {trade.returnPct}</b></td>

    </tr>
  );

  return(
    <>
      <table id="trade to show">
        <tbody>
          {listItems}
        </tbody>
      </table>;
    </>
  );
}
