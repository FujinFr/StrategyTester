// TokenTable — main view (spec §15): one row per token, on the shared DataTable.
// Router-free: the row asks `onSelect(mint)`, the page decides where to go.
import { Link } from '@mui/material';
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import type { TokenDto } from '../types';
import { shortAddress } from '../utils/tokens';
import { TokenStatusBadge } from './TokenStatusBadge';

export interface TokenTableProps {
  tokens: TokenDto[];
  onSelect?: (mint: string) => void;
}

export function TokenTable({ tokens, onSelect }: TokenTableProps) {
  const columns: DataTableColumn<TokenDto>[] = [
    {
      id: 'token', header: 'Token',
      cell: (t) => (
        <>
          <Link component="button" type="button" underline="hover" onClick={() => onSelect?.(t.mint)}>{t.symbol}</Link> {t.name}
        </>
      ),
    },
    { id: 'mint', header: 'Mint', mono: true, cell: (t) => <span title={t.mint}>{shortAddress(t.mint)}</span> },
    { id: 'status', header: 'Statut', cell: (t) => <TokenStatusBadge status={t.status} /> },
    { id: 'createdAt', header: 'Créé le (heure locale)', align: 'right', mono: true, cell: (t) => formatInstant(t.createdAt) },
  ];
  return <DataTable rows={tokens} columns={columns} rowKey={(t) => t.mint} ariaLabel="Tokens" empty="Aucun token." />;
}
