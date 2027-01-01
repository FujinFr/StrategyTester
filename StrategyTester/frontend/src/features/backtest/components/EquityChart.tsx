// EquityChart — the backtest equity curve, with each trade's entry/exit marked and buy and hold behind it, drawn by the shared TimeSeriesChart.
import { useMemo } from 'react';
import type { UTCTimestamp } from 'lightweight-charts';
import { TimeSeriesChart, type TimeSeriesPoint } from '@/common/components';
import type { BuyAndHold, EquityPoint, TradeDto } from '../types';
import { toTradeMarkers } from '../utils/trade-markers';
import './EquityChart.css';

interface EquityChartProps {
  equity: EquityPoint[];
  trades: TradeDto[];
  buyAndHold?: BuyAndHold;
}

export default function EquityChart({ equity, trades, buyAndHold }: EquityChartProps) {
  const points = useMemo(() => toTimeSeries(equity), [equity]);
  const markers = useMemo(() => toTradeMarkers(trades), [trades]);
  const holding = useMemo(() => buyAndHold && toTimeSeries(buyAndHold.equity), [buyAndHold]);
  return (
    <>
      {holding && (
        <p className="st-legend">
          <span className="st-legend__item">This strategy</span>
          <span className="st-legend__item st-legend__item--reference">Buy and hold</span>
        </p>
      )}
      <TimeSeriesChart points={points} reference={holding} markers={markers} />
    </>
  );
}

/** Engine time is already in UTC seconds, which is what lightweight-charts expects. */
function toTimeSeries(equity: EquityPoint[]): TimeSeriesPoint[] {
  return equity.map(({ time, equity: value }) => ({ time: time as UTCTimestamp, value }));
}
