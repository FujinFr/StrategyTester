// EquityChart — the backtest equity curve, with each trade's entry/exit marked, drawn by the shared TimeSeriesChart.
import { useMemo } from 'react';
import type { UTCTimestamp } from 'lightweight-charts';
import { TimeSeriesChart, type TimeSeriesPoint } from '@/common/components';
import type { EquityPoint, TradeDto } from '../types';
import { toTradeMarkers } from '../utils/trade-markers';

interface EquityChartProps {
  equity: EquityPoint[];
  trades: TradeDto[];
}

export default function EquityChart({ equity, trades }: EquityChartProps) {
  const points = useMemo(() => toTimeSeries(equity), [equity]);
  const markers = useMemo(() => toTradeMarkers(trades), [trades]);
  return <TimeSeriesChart points={points} markers={markers} />;
}

/** Engine time is already in UTC seconds, which is what lightweight-charts expects. */
function toTimeSeries(equity: EquityPoint[]): TimeSeriesPoint[] {
  return equity.map(({ time, equity: value }) => ({ time: time as UTCTimestamp, value }));
}
