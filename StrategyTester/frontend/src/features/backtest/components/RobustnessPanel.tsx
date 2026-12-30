// RobustnessPanel — the rule as written against the same one with shorter and longer periods.
import { Alert, Stack } from '@mui/material';
import { Card, DataTable, StatStrip, StatTile, type DataTableColumn } from '@/common/components';
import { formatPercent } from '@/common/utils/format';
import type { MarketRequest } from '../types';
import { summarizeRobustness, type Robustness, type VariantResult } from '../utils/robustness';
import { metricColumns } from './metric-columns';

type Props = {
  results: VariantResult[];
  /** The market of the request: the form may have changed since. */
  market: MarketRequest;
};

const COLUMNS: DataTableColumn<VariantResult>[] = [
  { id: 'change', header: 'Periods', sortValue: ({ changePct }) => changePct, cell: ({ changePct }) => <strong>{changeLabel(changePct)}</strong> },
  ...metricColumns<VariantResult>(),
];

export default function RobustnessPanel({ results, market }: Props) {
  const { originalPct, tested, winning, worstPct, medianPct }: Robustness = summarizeRobustness(results);
  const failed: VariantResult[] = results.filter(({ error }) => error !== null);
  return (
    <Stack spacing={2}>
      <StatStrip>
        <StatTile label="As written" value={formatPercent(originalPct ?? NaN)} delta={originalPct ?? undefined} />
        <StatTile label="Median once changed" value={formatPercent(medianPct ?? NaN)} delta={medianPct ?? undefined} />
        <StatTile label="Worst once changed" value={formatPercent(worstPct ?? NaN)} delta={worstPct ?? undefined} />
        <StatTile label="Changed and still winning" value={`${winning} of ${tested}`} />
      </StatStrip>
      <Card title={`Same rule on ${market.coin} (${market.interval} candles), other periods`}>
        <DataTable rows={results} columns={COLUMNS} rowKey={({ changePct }) => String(changePct)} ariaLabel="Result by change of the periods" />
      </Card>
      {failed.length > 0 && (
        <Card title="Changes left out">
          <ul>{failed.map(({ changePct, error }) => <li key={changePct}><strong>{changeLabel(changePct)}</strong>: {error}</li>)}</ul>
        </Card>
      )}
      <Alert severity="info">
        A result that collapses when the periods move a little was probably fitted to the past. One that holds is more credible, not
        guaranteed: try another asset and other dates too.
      </Alert>
    </Stack>
  );
}

function changeLabel(changePct: number): string {
  return changePct === 0 ? 'As written' : `${changePct > 0 ? '+' : ''}${changePct}%`;
}
