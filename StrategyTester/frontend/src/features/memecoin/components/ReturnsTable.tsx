// ReturnsTable — the typical change of the price after each verdict: one row per verdict, one column per horizon.
import { Badge, DataTable, type DataTableColumn } from '@/common/components';
import { RETURN_HORIZONS_SECS, type ReturnRowDto } from '../types';
import { formatChange, HORIZON_LABELS, returnsByStatus, type StatusReturns } from '../utils/returns';
import { TokenStatusBadge } from './TokenStatusBadge';

const COLUMNS: DataTableColumn<StatusReturns>[] = [
  { id: 'status', header: 'Verdict', cell: ({ status }) => <TokenStatusBadge status={status} /> },
  ...RETURN_HORIZONS_SECS.map((horizon): DataTableColumn<StatusReturns> => ({
    id: String(horizon), header: `${HORIZON_LABELS[horizon]} later`, align: 'right', mono: true,
    cell: ({ byHorizon }) => <Change bps={byHorizon[horizon]?.medianReturnBps ?? null} />,
  })),
];

export function ReturnsTable({ rows }: { rows: readonly ReturnRowDto[] }) {
  return <DataTable rows={returnsByStatus(rows)} columns={COLUMNS} rowKey={({ status }) => status} ariaLabel="Typical price change after each verdict" empty="No price read yet: the first ones come a minute after a verdict." />;
}

function Change({ bps }: { bps: number | null }) {
  if (bps === null) return <>{formatChange(bps)}</>;
  return <Badge tone={bps > 0 ? 'up' : bps < 0 ? 'down' : 'neutral'}>{formatChange(bps)}</Badge>;
}
