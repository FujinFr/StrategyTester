// PositionTable — paper positions, one row each, on the shared DataTable. Router-free: `onSelect(id)`.
import { Link } from '@mui/material';
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { formatSol } from '../utils/amounts';
import type { PositionDto } from '../types';
import { EXIT_REASON_LABELS, positionPnl } from '../utils/paper';
import { shortAddress } from '../utils/tokens';
import { PnlBadge } from './PnlBadge';
import { PositionStatusBadge } from './PositionStatusBadge';

export interface PositionTableProps {
  positions: PositionDto[];
  onSelect?: (id: string) => void;
}

export function PositionTable({ positions, onSelect }: PositionTableProps) {
  const columns: DataTableColumn<PositionDto>[] = [
    {
      id: 'mint', header: 'Token', mono: true,
      cell: (p) => (
        // The accessible name tells two positions on the same token apart.
        <Link component="button" type="button" underline="hover" title={p.mint} onClick={() => onSelect?.(p.id)}
          aria-label={`Voir la position ouverte le ${formatInstant(p.openedAt)} sur ${shortAddress(p.mint)}`}>
          {shortAddress(p.mint)}
        </Link>
      ),
    },
    { id: 'status', header: 'Statut', cell: (p) => <PositionStatusBadge status={p.status} /> },
    { id: 'openedAt', header: 'Ouverte le (heure locale)', align: 'right', mono: true, cell: (p) => formatInstant(p.openedAt) },
    { id: 'entry', header: 'Mise', align: 'right', mono: true, cell: (p) => formatSol(p.entrySolLamports) },
    { id: 'pnl', header: 'PnL', align: 'right', mono: true, cell: (p) => <PnlBadge lamports={positionPnl(p)} /> },
    { id: 'exit', header: 'Sortie', cell: (p) => (p.exitReason === null ? '—' : EXIT_REASON_LABELS[p.exitReason]) },
  ];
  return <DataTable rows={positions} columns={columns} rowKey={(p) => p.id} ariaLabel="Positions" empty="Aucune position." />;
}
