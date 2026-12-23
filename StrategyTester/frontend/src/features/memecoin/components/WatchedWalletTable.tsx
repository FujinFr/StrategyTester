// WatchedWalletTable — the wallets whose purchases are followed, removed ones included, on the shared DataTable.
// The address is written in full: no other page shows it.
import { Badge, DataTable, type DataTableColumn } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import type { WatchedWalletDto } from '../types';

const COLUMNS: DataTableColumn<WatchedWalletDto>[] = [
  { id: 'address', header: 'Adresse', mono: true, cell: (w) => w.address },
  { id: 'active', header: 'Suivi', cell: (w) => <Badge tone={w.active ? 'up' : 'neutral'}>{w.active ? 'Suivi' : 'Retiré'}</Badge> },
  { id: 'createdAt', header: 'Ajouté le (heure locale)', align: 'right', mono: true, cell: (w) => formatInstant(w.createdAt) },
  { id: 'deactivatedAt', header: 'Retiré le (heure locale)', align: 'right', mono: true, cell: (w) => (w.deactivatedAt === null ? '—' : formatInstant(w.deactivatedAt)) },
];

export function WatchedWalletTable({ wallets }: { wallets: WatchedWalletDto[] }) {
  return <DataTable rows={wallets} columns={COLUMNS} rowKey={(w) => w.address} ariaLabel="Portefeuilles suivis" empty="Aucun portefeuille suivi." />;
}
