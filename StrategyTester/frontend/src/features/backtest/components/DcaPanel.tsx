// DcaPanel — the regular purchases next to the whole sum at once: figures, funding, value against the money put in.
import { useMemo } from 'react';
import type { UTCTimestamp } from 'lightweight-charts';
import { Alert, Stack } from '@mui/material';
import { Card, DataTable, StatStrip, StatTile, type DataTableColumn } from '@/common/components';
import { TimeSeriesChart, type TimeSeriesPoint } from '@/common/components/charts/TimeSeriesChart/TimeSeriesChart';
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { DcaOutcome, DcaResponse, FundingEffect } from '../types';
import { versusLumpSum } from '../utils/dca';
import CurveLegend from './CurveLegend';

type Row = { name: string; outcome: DcaOutcome; funding: FundingEffect | null };

const COLUMNS: DataTableColumn<Row>[] = [
  { id: 'name', header: 'Way to buy', cell: ({ name }) => <strong>{name}</strong> },
  { id: 'value', header: 'Final value', align: 'right', mono: true, cell: ({ outcome }) => formatNumber(outcome.finalValue) },
  { id: 'return', header: 'Return', align: 'right', mono: true, cell: ({ outcome }) => formatPercent(outcome.totalReturnPct) },
  { id: 'funded', header: 'After funding', align: 'right', mono: true, cell: ({ funding }) => formatPercent(funding?.totalReturnPct ?? NaN) },
  { id: 'annual', header: 'Per year', align: 'right', mono: true, cell: ({ outcome }) => formatPercent(outcome.annualReturnPct ?? NaN) },
  { id: 'worst', header: 'Worst loss', align: 'right', mono: true, cell: ({ outcome }) => formatPercent(outcome.worstLossPct) },
  { id: 'price', header: 'Average price', align: 'right', mono: true, cell: ({ outcome }) => formatPrice(outcome.averagePrice) },
];

export default function DcaPanel({ result }: { result: DcaResponse }) {
  const { invested, purchases, plan, lumpSum, curve, funding }: DcaResponse = result;
  const value: TimeSeriesPoint[] = useMemo(() => curve.map((point) => ({ time: point.time as UTCTimestamp, value: point.value })), [curve]);
  const putIn: TimeSeriesPoint[] = useMemo(() => curve.map((point) => ({ time: point.time as UTCTimestamp, value: point.invested })), [curve]);
  const rows: Row[] = [
    { name: 'Little by little', outcome: plan, funding: funding.strategy },
    { name: 'All on the first day', outcome: lumpSum, funding: funding.buyAndHold },
  ];
  return (
    <>
      <StatStrip>
        <StatTile label="Money put in" value={formatNumber(invested)} hint={`${purchases} ${purchases === 1 ? 'purchase' : 'purchases'}`} />
        <StatTile label="Final value" value={formatNumber(plan.finalValue)} delta={plan.totalReturnPct} hint={`Return: ${formatPercent(plan.totalReturnPct)}`} />
        <StatTile label="Average price paid" value={formatPrice(plan.averagePrice)} />
      </StatStrip>
      <Card title="Value over time">
        <CurveLegend line="Value" reference="Money put in" />
        <TimeSeriesChart points={value} reference={putIn} />
      </Card>
      <Card title="Little by little, or all at once">
        <Stack spacing={2}>
          <p>{versusLumpSum(result)}</p>
          <DataTable rows={rows} columns={COLUMNS} rowKey={({ name }) => name} ariaLabel="Result by way to buy" />
          {funding.error !== null && <p>Funding not counted. {funding.error}</p>}
          <Alert severity="info">
            All at once supposes that you had the whole sum on the first day. The yearly return counts each purchase from its own date.
            The worst loss is measured against the money already put in. Funding is an estimate; only its own column counts it.
          </Alert>
        </Stack>
      </Card>
    </>
  );
}

/** Two decimals, more under 1: some perps trade far below a cent. */
function formatPrice(price: number | null): string {
  if (price === null) return formatNumber(NaN);
  return price >= 1 ? formatNumber(price) : price.toLocaleString('en-US', { maximumSignificantDigits: 4 });
}
