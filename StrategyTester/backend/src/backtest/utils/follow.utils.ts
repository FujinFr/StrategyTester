// Pure helpers of a followed rule: what happened since an instant, cut out of a backtest that started long before it.
import { CANDLE_STRIDE, type IBacktestResult, type IEquityPoint, type ITrade } from '../../engine/interfaces/engine.interface';
import { FOLLOWED_CAPITAL, type IFollowReport, type IOpenPosition } from '../interfaces/follow.interface';

/** Index of the last candle closed at `since`, -1 when there is none. Times in Unix seconds. */
export function lastClosedCandle(candles: Float64Array, since: number, stepSeconds: number): number {
  let last = -1;
  for (let i = 0; i * CANDLE_STRIDE < candles.length && candles[i * CANDLE_STRIDE]! + stepSeconds <= since; i++) last = i;
  return last;
}

/**
 * The same candles, the last one never closing exactly at its open: its trades then tell a rule that got out at that open from a
 * position still held, which the engine closes at the last close. The difference is far below what a figure shows.
 */
export function withDistinctLastClose(candles: Float64Array): Float64Array {
  const last: number = candles.length - CANDLE_STRIDE;
  if (candles[last + 1] !== candles[last + 4]) return candles;
  const copy: Float64Array = candles.slice();
  copy[last + 4]! *= 1 + 1e-12;
  return copy;
}

/** `start` = the index given by `lastClosedCandle`. Both results come from `candles` (see `withDistinctLastClose`), the last one being still open. */
export function toFollowReport(candles: Float64Array, start: number, result: IBacktestResult, holding: IBacktestResult): IFollowReport {
  const lastCandle: number = candles.length - CANDLE_STRIDE;
  const price: number = candles[lastCandle + 4]!;
  const open: ITrade | null = openTrade(result.trades, candles[lastCandle]!, candles[lastCandle + 1]!);
  const startTime: number = candles[start * CANDLE_STRIDE]!;
  const equity: IEquityPoint[] = fromCapital(result.equity.slice(start));
  const holdingEquity: IEquityPoint[] = fromCapital(holding.equity.slice(start));
  return {
    price,
    position: open && toPosition(open),
    returnPct: changePct(equity),
    holdingPct: changePct(holdingEquity),
    // a trade is closed at the open of a candle: that of `start` was before the user followed the rule
    trades: result.trades.filter((trade) => trade !== open && trade.exitTime > startTime),
    equity,
    holdingEquity,
  };
}

/** The engine closes what is still held at the last close: that trade is not over. A rule that gets out does it at an open. */
function openTrade(trades: ITrade[], lastTime: number, lastOpen: number): ITrade | null {
  const last: ITrade | undefined = trades[trades.length - 1];
  return last && last.exitTime === lastTime && last.exitPrice !== lastOpen ? last : null;
}

function toPosition({ side, entryTime, entryPrice, returnPct }: ITrade): IOpenPosition {
  return { side, entryTime, entryPrice, returnPct };
}

/** The same curve, started from `FOLLOWED_CAPITAL`: the two curves are read from the same point. */
function fromCapital(points: IEquityPoint[]): IEquityPoint[] {
  const scale: number = FOLLOWED_CAPITAL / points[0]!.equity;
  return points.map(({ time, equity }) => ({ time, equity: equity * scale }));
}

function changePct(points: IEquityPoint[]): number {
  return 100 * (points[points.length - 1]!.equity / points[0]!.equity - 1);
}
