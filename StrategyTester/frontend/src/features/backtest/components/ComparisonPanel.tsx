// ComparisonPanel — the summary over the tested coins, then one sortable row per coin (figures, or why there are none).
import { Alert, Stack } from '@mui/material';
import { Badge, Card, DataTable, StatStrip, StatTile, type DataTableColumn } from '@/common/components';
import { formatNumber, formatPercent, NOT_A_NUMBER } from '@/common/utils/format';
import type { CoinResult, ComparisonResponse, MetricsDto } from '../types';

const metric = (id: keyof MetricsDto, header: string, format: (value: number) => string): DataTableColumn<CoinResult> => ({
  id, header, align: 'right', mono: true,
  cell: ({ metrics }) => (metrics ? format(metrics[id]) : NOT_A_NUMBER),
  sortValue: ({ metrics }) => (metrics ? metrics[id] : null),
});

const COLUMNS: DataTableColumn<CoinResult>[] = [
  { id: 'coin', header: 'Asset', cell: ({ coin }) => <strong>{coin}</strong> },
  {
    ...metric('totalReturnPct', 'Return', formatPercent),
    cell: ({ metrics }) => (metrics
      ? <Badge tone={metrics.totalReturnPct > 0 ? 'up' : metrics.totalReturnPct < 0 ? 'down' : 'neutral'}>{formatPercent(metrics.totalReturnPct)}</Badge>
      : NOT_A_NUMBER),
  },
  metric('sharpe', 'Sharpe', formatNumber),
  metric('maxDDPct', 'Max drawdown', formatPercent),
  metric('winRatePct', 'Winning trades', formatPercent),
  metric('numTrades', 'Trades', String),
];

export default function ComparisonPanel({ comparison }: { comparison: ComparisonResponse }) {
  const { coins, medianReturnPct, winningCoinsPct }: ComparisonResponse = comparison;
  const failed: CoinResult[] = coins.filter(({ error }) => error !== null);
  return (
    <Stack spacing={2}>
      <StatStrip>
        <StatTile label="Median return" value={formatPercent(medianReturnPct ?? NaN)} delta={medianReturnPct ?? undefined} />
        <StatTile label="Winning assets" value={formatPercent(winningCoinsPct ?? NaN, 0)} />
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
