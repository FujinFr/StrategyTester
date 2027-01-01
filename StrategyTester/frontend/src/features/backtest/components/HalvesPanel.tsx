// HalvesPanel — the same rule on the first and on the second half of the period, each next to buying and holding.
import { Alert, Stack } from '@mui/material';
import { Card, DataTable, type DataTableColumn } from '@/common/components';
import { formatPercent, formatUtc } from '@/common/utils/format';
import type { HalfResult } from '../utils/halves';
import { metricColumns } from './metric-columns';

type Props = { results: HalfResult[] };

const COLUMNS: DataTableColumn<HalfResult>[] = [
  { id: 'half', header: 'Period', cell: ({ name }) => <strong>{name}</strong> },
  { id: 'dates', header: 'Dates', mono: true, cell: ({ market }) => `${day(market.beginTime)} – ${day(market.endTime)}` },
  { id: 'holding', header: 'Buy and hold', align: 'right', mono: true, cell: ({ holdingPct }) => formatPercent(holdingPct ?? NaN) },
  ...metricColumns<HalfResult>(),
];

export default function HalvesPanel({ results }: Props) {
  const failed: HalfResult[] = results.filter(({ error }) => error !== null);
  return (
    <Card title="Rule as written, on each half of the period">
      <Stack spacing={2}>
        <DataTable rows={results} columns={COLUMNS} rowKey={({ name }) => name} ariaLabel="Result by half of the period" />
        {failed.length > 0 && <ul>{failed.map(({ name, error }) => <li key={name}><strong>{name}</strong>: {error}</li>)}</ul>}
        <Alert severity="info">
          A rule that only earns on one half may owe its result to the market of that time. Each half starts over: the indicators need
          their first candles again. If you chose the rule after seeing the whole period, neither half is new to it.
        </Alert>
      </Stack>
    </Card>
  );
}

function day(seconds: number): string {
  return formatUtc(seconds * 1000, 'dd/MM/yyyy');
}
