// EquityChart — the backtest equity curve, drawn by the shared TimeSeriesChart.
import { useMemo } from 'react';
import type { UTCTimestamp } from 'lightweight-charts';
import { TimeSeriesChart, type TimeSeriesPoint } from '@/common/components';
import type { EquityPoint } from '../types';

interface EquityChartProps {
  equity: EquityPoint[];
}

export default function EquityChart({ equity }: EquityChartProps) {
  const points = useMemo(() => toTimeSeries(equity), [equity]);
  return <TimeSeriesChart points={points} />;
}

/** Engine time is already in UTC seconds, which is what lightweight-charts expects. */
function toTimeSeries(equity: EquityPoint[]): TimeSeriesPoint[] {
  return equity.map(({ time, equity: value }) => ({ time: time as UTCTimestamp, value }));
}
