// TimeSeriesChart — price / equity over time, on TradingView lightweight-charts.
// Imperative lib: create the chart in a useEffect on a ref, and REMOVE it in the cleanup.
// Doc: https://tradingview.github.io/lightweight-charts/tutorials/react/simple
import { useEffect, useRef } from 'react';
import { ColorType, createChart, LineSeries, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import './TimeSeriesChart.css';

export interface TimeSeriesPoint {
  time: UTCTimestamp;
  value: number;
}

export interface TimeSeriesChartProps {
  points: TimeSeriesPoint[];
  height?: number;
}

export function TimeSeriesChart({ points, height = 320 }: TimeSeriesChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  // Create once; the size follows the container (autoSize).

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const css = getComputedStyle(container);
    const token = (name: string) => css.getPropertyValue(name).trim();

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: token('--st-text-muted'),
      },
      grid: {
        vertLines: { color: token('--st-border') },
        horzLines: { color: token('--st-border') },
      },
      timeScale: { borderColor: token('--st-border') },
      rightPriceScale: { borderColor: token('--st-border') },
    });
    chartRef.current = chart;
    seriesRef.current = chart.addSeries(LineSeries, { color: token('--st-accent'), lineWidth: 2 });
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // New data: only the series changes, the chart is kept.
  useEffect(() => {
    seriesRef.current?.setData(points);
    chartRef.current?.timeScale().fitContent();
  }, [points]);

  return <div ref={containerRef} className="st-timeseries" style={{ height }} />;
}
