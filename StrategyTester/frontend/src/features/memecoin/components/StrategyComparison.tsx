// StrategyComparison — the paper strategies side by side, one row each. What the difference means: utils/read-performance.ts.
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatNumber, NOT_A_NUMBER } from '@/common/utils/format';
import type { PaperStrategy, PerformanceDto } from '../types';
import { formatBps } from '../utils/assessment';
import { formatSignedSol, PAPER_STRATEGY_LABELS } from '../utils/paper';
import { PnlBadge } from './PnlBadge';

export interface StrategyResult {
  strategy: PaperStrategy;
  performance: PerformanceDto;
}

const COLUMNS: DataTableColumn<StrategyResult>[] = [
  { id: 'strategy', header: 'Strategy', cell: ({ strategy }) => PAPER_STRATEGY_LABELS[strategy] },
  { id: 'closed', header: 'Closed', align: 'right', mono: true, cell: ({ performance }) => formatNumber(performance.closedPositions, 0) },
  {
    id: 'winRate', header: 'Win rate', align: 'right', mono: true,
    cell: ({ performance: { winRateBps } }) => formatBps(winRateBps),
  },
  {
    id: 'average', header: 'Average gain per position', align: 'right', mono: true,
    cell: ({ performance: { expectancyLamports } }) => (expectancyLamports === null ? NOT_A_NUMBER : formatSignedSol(expectancyLamports)),
  },
  { id: 'net', header: 'Net PnL', align: 'right', mono: true, cell: ({ performance }) => <PnlBadge lamports={performance.netPnlLamports} /> },
];

export function StrategyComparison({ results }: { results: StrategyResult[] }) {
  return <DataTable rows={results} columns={COLUMNS} rowKey={({ strategy }) => strategy} ariaLabel="Strategies compared" empty="No result yet." />;
}
