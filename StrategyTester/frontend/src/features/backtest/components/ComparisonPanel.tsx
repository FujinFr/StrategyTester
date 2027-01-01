// ComparisonPanel — the summary over the tested coins, then one sortable row per coin (figures, or why there are none).
import { Alert, Stack } from '@mui/material';
import { Card, DataTable, StatStrip, StatTile, type DataTableColumn } from '@/common/components';
import { formatPercent } from '@/common/utils/format';
import type { CoinResult, ComparisonResponse } from '../types';
import { metricColumns } from './metric-columns';

const COLUMNS: DataTableColumn<CoinResult>[] = [
  { id: 'coin', header: 'Asset', cell: ({ coin }) => <strong>{coin}</strong> },
  {
    id: 'holding', header: 'Buy and hold', align: 'right', mono: true,
    cell: ({ holdingPct }) => formatPercent(holdingPct ?? NaN), sortValue: ({ holdingPct }) => holdingPct,
  },
  ...metricColumns<CoinResult>(),
];

export default function ComparisonPanel({ comparison }: { comparison: ComparisonResponse }) {
  const { coins, medianReturnPct, winningCoinsPct, beatingHoldingPct }: ComparisonResponse = comparison;
  const failed: CoinResult[] = coins.filter(({ error }) => error !== null);
  return (
    <Stack spacing={2}>
      <StatStrip>
        <StatTile label="Median return" value={formatPercent(medianReturnPct ?? NaN)} delta={medianReturnPct ?? undefined} />
        <StatTile label="Winning assets" value={formatPercent(winningCoinsPct ?? NaN, 0)} />
        <StatTile label="Better than holding" value={formatPercent(beatingHoldingPct ?? NaN, 0)} hint="Share of the assets" />
        <StatTile label="Assets tested" value={`${coins.length - failed.length} of ${coins.length}`} />
      </StatStrip>
      <Alert severity="warning">
        Picking assets because they are heavily traded today flatters the result: the ones that collapsed since are not in the list.
      </Alert>
      <Card title="By asset">
        <DataTable rows={coins} columns={COLUMNS} rowKey={({ coin }) => coin} ariaLabel="Result by asset" />
      </Card>
      {failed.length > 0 && (
        <Card title="Assets not tested">
          <ul>{failed.map(({ coin, error }) => <li key={coin}><strong>{coin}</strong>: {error}</li>)}</ul>
        </Card>
      )}
    </Stack>
  );
}
