// TradeTable — the decision log of one paper position: each simulated execution with its reasons, on the shared DataTable.
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatInstantSeconds } from '@/common/utils/format';
import { formatSol, formatTokens } from '../utils/amounts';
import type { TradeDto } from '../types';

const SIDE_LABELS: Record<TradeDto['side'], string> = { buy: 'Buy', sell: 'Sell' };

// To the second: the simulated latency between the snapshot and the execution must be visible.
const COLUMNS: DataTableColumn<TradeDto>[] = [
  { id: 'side', header: 'Side', cell: (t) => SIDE_LABELS[t.side] },
  { id: 'at', header: 'Executed (local time)', align: 'right', mono: true, cell: (t) => formatInstantSeconds(t.at) },
  { id: 'snapshot', header: 'Curve snapshot (local time)', align: 'right', mono: true, cell: (t) => formatInstantSeconds(t.curveSnapshotAt) },
  { id: 'sol', header: 'SOL', align: 'right', mono: true, cell: (t) => formatSol(t.solLamports) },
  { id: 'tokens', header: 'Tokens', align: 'right', mono: true, cell: (t) => formatTokens(t.tokens) },
  { id: 'reasons', header: 'Reasons', cell: (t) => t.reasons.join(' · ') || '—' },
];

export function TradeTable({ trades }: { trades: TradeDto[] }) {
  return <DataTable rows={trades} columns={COLUMNS} rowKey={(t) => t.id} ariaLabel="Executions" empty="No execution." />;
}
