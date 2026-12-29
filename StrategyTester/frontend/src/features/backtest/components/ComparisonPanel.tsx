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
  { id: 'coin', header: 'Actif', cell: ({ coin }) => <strong>{coin}</strong> },
  {
    ...metric('totalReturnPct', 'Rendement', formatPercent),
    cell: ({ metrics }) => (metrics
      ? <Badge tone={metrics.totalReturnPct > 0 ? 'up' : metrics.totalReturnPct < 0 ? 'down' : 'neutral'}>{formatPercent(metrics.totalReturnPct)}</Badge>
      : NOT_A_NUMBER),
  },
  metric('sharpe', 'Sharpe', formatNumber),
  metric('maxDDPct', 'Max drawdown', formatPercent),
  metric('winRatePct', 'Trades gagnants', formatPercent),
  metric('numTrades', 'Trades', String),
];

export default function ComparisonPanel({ comparison }: { comparison: ComparisonResponse }) {
  const { coins, medianReturnPct, winningCoinsPct }: ComparisonResponse = comparison;
  const failed: CoinResult[] = coins.filter(({ error }) => error !== null);
  return (
    <Stack spacing={2}>
      <StatStrip>
        <StatTile label="Rendement médian" value={formatPercent(medianReturnPct ?? NaN)} delta={medianReturnPct ?? undefined} />
        <StatTile label="Actifs gagnants" value={formatPercent(winningCoinsPct ?? NaN, 0)} />
        <StatTile label="Actifs testés" value={`${coins.length - failed.length} sur ${coins.length}`} />
      </StatStrip>
      <Alert severity="warning">
        Choisir des actifs parce qu'ils sont très échangés aujourd'hui embellit le résultat : ceux qui se sont effondrés depuis ne sont pas dans la liste.
      </Alert>
      <Card title="Par actif">
        <DataTable rows={coins} columns={COLUMNS} rowKey={({ coin }) => coin} ariaLabel="Résultat par actif" />
      </Card>
      {failed.length > 0 && (
        <Card title="Actifs non testés">
          <ul>{failed.map(({ coin, error }) => <li key={coin}><strong>{coin}</strong> : {error}</li>)}</ul>
        </Card>
      )}
    </Stack>
  );
}
