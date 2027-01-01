// EquityChart — the backtest equity curve, with each trade's entry/exit marked and buy and hold behind it, drawn by the shared TimeSeriesChart.
import { useMemo } from 'react';
import type { UTCTimestamp } from 'lightweight-charts';
import { TimeSeriesChart, type TimeSeriesPoint } from '@/common/components/charts/TimeSeriesChart/TimeSeriesChart';
import type { EquityPoint, TradeDto } from '../types';
import { toTradeMarkers } from '../utils/trade-markers';
import CurveLegend from './CurveLegend';


interface EquityChartProps {
  equity: EquityPoint[];
  trades: TradeDto[];
  /** Curve of buying and holding, drawn behind. */
  holdingEquity?: EquityPoint[];
  /** Name of the curve in the legend. */
  line?: string;
}

export default function EquityChart({ equity, trades, holdingEquity, line = 'This strategy' }: EquityChartProps) {
  const points = useMemo(() => toTimeSeries(equity), [equity]);
  const markers = useMemo(() => toTradeMarkers(trades), [trades]);
  const holding = useMemo(() => holdingEquity && toTimeSeries(holdingEquity), [holdingEquity]);
  return (
    <>
      {holding && <CurveLegend line={line} reference="Buy and hold" />}
      <TimeSeriesChart points={points} reference={holding} markers={markers} />
    </>
  );
}

/** Engine time is already in UTC seconds, which is what lightweight-charts expects. */
function toTimeSeries(equity: EquityPoint[]): TimeSeriesPoint[] {
  return equity.map(({ time, equity: value }) => ({ time: time as UTCTimestamp, value }));
}
