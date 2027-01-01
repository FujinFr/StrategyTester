// TimeSeriesChart — price / equity over time, on TradingView lightweight-charts.
// Imperative lib: create the chart in a useEffect on a ref, and REMOVE it in the cleanup.
// Doc: https://tradingview.github.io/lightweight-charts/tutorials/react/simple
import { useEffect, useRef } from 'react';
import {
  ColorType, createChart, createSeriesMarkers, LineSeries, LineStyle,
  type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { isIntradaySeries } from '@/common/utils/time-scale';
import './TimeSeriesChart.css';

export interface TimeSeriesPoint {
  time: UTCTimestamp;
  value: number;
}

/** Colour of a marker, resolved from the design tokens by the chart (keeps theming in one place). */
export type MarkerTone = 'accent' | 'muted' | 'up' | 'down';

/** A point annotation (e.g. a trade entry/exit); markers must be sorted by time. */
export interface TimeSeriesMarker {
  time: UTCTimestamp;
  position: 'aboveBar' | 'belowBar' | 'inBar';
  shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
  tone: MarkerTone;
  text?: string;
}

export interface TimeSeriesChartProps {
  points: TimeSeriesPoint[];
  /** A second line to judge the first one against: muted, dashed, behind it. */
  reference?: TimeSeriesPoint[];
  markers?: TimeSeriesMarker[];
  height?: number;
}

const TONE_TOKENS: Record<MarkerTone, string> = {
  accent: '--st-accent',
  muted: '--st-text-muted',
  up: '--st-up',
  down: '--st-down',
};

export function TimeSeriesChart({ points, reference, markers, height = 320 }: TimeSeriesChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const referenceRef = useRef<ISeriesApi<'Line'> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  // Create once; the size follows the container (autoSize).

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const css = getComputedStyle(container);
    const token = (name: string) => css.getPropertyValue(name).trim();

    const chart = createChart(container, {
      autoSize: true,
      localization: { locale: 'en-US' }, // else the months follow the browser, in an app that is in English
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: token('--st-text-muted'),
        fontFamily: token('--st-font-sans'),
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: token('--st-border') },
      },
      timeScale: { borderColor: token('--st-border') },
      rightPriceScale: { borderColor: token('--st-border') },
    });
    chartRef.current = chart;
    referenceRef.current = chart.addSeries(LineSeries, { // added first: drawn behind
      color: token('--st-text-muted'), lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false,
    });
    const series = chart.addSeries(LineSeries, { color: token('--st-accent'), lineWidth: 2 });
    seriesRef.current = series;
    markersRef.current = createSeriesMarkers(series, []);
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      referenceRef.current = null;
      markersRef.current = null;
    };
  }, []);

  // New data: only the series changes, the chart is kept.
  useEffect(() => {
    seriesRef.current?.setData(points);
    referenceRef.current?.setData(reference ?? []);
    // Hours on the axis only for intraday candles (the response does not carry the interval).
    chartRef.current?.timeScale().applyOptions({ timeVisible: isIntradaySeries(points) });
    chartRef.current?.timeScale().fitContent();
  }, [points, reference]);

  // Markers follow the points' effect (declared after it), so they land on loaded data.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !markersRef.current) return;
    const css = getComputedStyle(container);
    markersRef.current.setMarkers((markers ?? []).map((m) => toSeriesMarker(m, css)));
  }, [markers]);

  return <div ref={containerRef} className="st-timeseries" style={{ height }} />;
}

function toSeriesMarker({ tone, ...m }: TimeSeriesMarker, css: CSSStyleDeclaration): SeriesMarker<Time> {
  return { ...m, color: css.getPropertyValue(TONE_TOKENS[tone]).trim() };
}
