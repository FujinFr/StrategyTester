// WatchedWalletTable — the wallets whose purchases are followed, removed ones included, on the shared DataTable.
// The address is written in full: no other page shows it.
import { Badge, DataTable, type DataTableColumn } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import type { WatchedWalletDto } from '../types';

const COLUMNS: DataTableColumn<WatchedWalletDto>[] = [
  { id: 'address', header: 'Address', mono: true, cell: (w) => w.address },
  { id: 'active', header: 'Tracked', cell: (w) => <Badge tone={w.active ? 'up' : 'neutral'}>{w.active ? 'Tracked' : 'Removed'}</Badge> },
  { id: 'createdAt', header: 'Added (local time)', align: 'right', mono: true, cell: (w) => formatInstant(w.createdAt) },
  { id: 'deactivatedAt', header: 'Removed (local time)', align: 'right', mono: true, cell: (w) => (w.deactivatedAt === null ? '—' : formatInstant(w.deactivatedAt)) },
];

export function WatchedWalletTable({ wallets }: { wallets: WatchedWalletDto[] }) {
  return <DataTable rows={wallets} columns={COLUMNS} rowKey={(w) => w.address} ariaLabel="Tracked wallets" empty="No tracked wallet. The administrator of the app adds them, by public address only." />;
}
