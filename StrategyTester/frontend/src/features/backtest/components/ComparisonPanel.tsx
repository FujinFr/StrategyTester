// ComparisonPanel — the summary over the tested coins, then one sortable row per coin (figures, or why there are none).
import { Alert, Stack } from '@mui/material';
import { Card, DataTable, StatTile, type DataTableColumn } from '@/common/components';
import { formatPercent } from '@/common/utils/format';
import type { CoinResult, ComparisonResponse } from '../types';
import { metricColumns } from './metric-columns';

const COLUMNS: DataTableColumn<CoinResult>[] = [
  { id: 'coin', header: 'Actif', cell: ({ coin }) => <strong>{coin}</strong> },
  ...metricColumns<CoinResult>(),
];

export default function ComparisonPanel({ comparison }: { comparison: ComparisonResponse }) {
  const { coins, medianReturnPct, winningCoinsPct }: ComparisonResponse = comparison;
  const failed: CoinResult[] = coins.filter(({ error }) => error !== null);
  return (
    <Stack spacing={2}>
      <div className="st-grid">
        <StatTile label="Rendement médian" value={formatPercent(medianReturnPct ?? NaN)} delta={medianReturnPct ?? undefined} />
        <StatTile label="Actifs gagnants" value={formatPercent(winningCoinsPct ?? NaN, 0)} />
        <StatTile label="Actifs testés" value={`${coins.length - failed.length} sur ${coins.length}`} />
      </div>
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
