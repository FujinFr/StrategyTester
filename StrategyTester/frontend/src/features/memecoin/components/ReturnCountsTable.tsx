// ReturnCountsTable — how many tokens are behind each typical change, at one horizon, with those it says nothing of.
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatNumber } from '@/common/utils/format';
import type { ReturnHorizonSecs, ReturnRowDto } from '../types';
import { HORIZON_LABELS, outOfMeasured, returnsByStatus } from '../utils/returns';
import { TokenStatusBadge } from './TokenStatusBadge';

const COLUMNS: DataTableColumn<ReturnRowDto>[] = [
  { id: 'status', header: 'Verdict', cell: ({ status }) => <TokenStatusBadge status={status} /> },
  { id: 'rose', header: 'Price went up', align: 'right', mono: true, cell: (row) => outOfMeasured(row.rose, row) },
  { id: 'doubled', header: 'Price doubled', align: 'right', mono: true, cell: (row) => outOfMeasured(row.doubled, row) },
  { id: 'graduated', header: 'Graduated', align: 'right', mono: true, cell: ({ graduated }) => formatNumber(graduated, 0) },
  { id: 'missing', header: 'Missing', align: 'right', mono: true, cell: ({ missing }) => formatNumber(missing, 0) },
];

export interface ReturnCountsTableProps {
  rows: readonly ReturnRowDto[];
  horizon: ReturnHorizonSecs;
}

export function ReturnCountsTable({ rows, horizon }: ReturnCountsTableProps) {
  const shown: ReturnRowDto[] = returnsByStatus(rows).flatMap(({ byHorizon }) => byHorizon[horizon] ?? []);
  return <DataTable rows={shown} columns={COLUMNS} rowKey={({ status }) => status} ariaLabel={`Tokens counted ${HORIZON_LABELS[horizon]} later`} empty={`No token has reached ${HORIZON_LABELS[horizon]} yet.`} />;
}
