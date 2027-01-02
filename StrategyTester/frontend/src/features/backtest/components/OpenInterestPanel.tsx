// OpenInterestPanel — the open positions of a coin against its price, hour by hour, and what the last day says.
import { useMemo } from 'react';
import { TimeSeriesChart } from '@/common/components/charts/TimeSeriesChart/TimeSeriesChart';
import { formatUtc } from '@/common/utils/format';
import type { OpenInterestHistory } from '../types';
import { dayChange, describeDayChange, toCurves, type DayChange, type OpenInterestCurves } from '../utils/open-interest';
import CurveLegend from './CurveLegend';

export default function OpenInterestPanel({ history: { isRecording, points } }: { history: OpenInterestHistory }) {
  const { positions, price }: OpenInterestCurves = useMemo(() => toCurves(points), [points]);
  const change: DayChange | null = useMemo(() => dayChange(points), [points]);
  if (!isRecording) return <p>This server does not record the open positions: it has no database.</p>;
  if (positions.length < 2) return <p>Not enough hours recorded for this asset yet. One is added every hour.</p>;
  const lastHour = `${formatUtc(points[points.length - 1].time * 1000)} UTC`;
  return (
    <>
      {change && <p><strong>In the 24 hours up to {lastHour}:</strong> {describeDayChange(change)}</p>}
      <CurveLegend line="Open positions" reference="Price" />
      <TimeSeriesChart points={positions} reference={price} />
      <p className="st-label">
        Change in % since {formatUtc(positions[0].time * 1000)} UTC, up to {lastHour}. Positions are counted in coins, so the price alone does not move them. The hours when the server was stopped are missing.
      </p>
    </>
  );
}
