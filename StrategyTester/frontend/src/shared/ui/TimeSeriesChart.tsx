// TimeSeriesChart — price / equity over time, on TradingView lightweight-charts.
// Imperative lib: create the chart in a useEffect on a ref, and REMOVE it in the cleanup.
// Doc: https://tradingview.github.io/lightweight-charts/tutorials/react/simple
import { createChart, LineSeries, type UTCTimestamp } from 'lightweight-charts';
import './TimeSeriesChart.css';

export interface TimeSeriesPoint {
  time: UTCTimestamp;
  value: number;
}

export interface TimeSeriesChartProps {
  points: TimeSeriesPoint[];
  height?: number;
}

export function TimeSeriesChart(props: TimeSeriesChartProps) {
  void [props, createChart, LineSeries];
  return null; // TODO
}
