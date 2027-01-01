// TokenTable — main view (spec §15): one row per token, on the shared DataTable.
// Router-free: the row asks `onSelect(mint)`, the page decides where to go.
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatAge, formatInstant } from '@/common/utils/format';
import type { TokenDto } from '../types';
import { shortAddress } from '../utils/tokens';
import { TokenLinkCell } from './TokenLinkCell';
import { TokenStatusBadge } from './TokenStatusBadge';

export interface TokenTableProps {
  tokens: TokenDto[];
  /** Epoch ms the ages are counted to. */
  now: number;
  onSelect?: (mint: string) => void;
}

export function TokenTable({ tokens, now, onSelect }: TokenTableProps) {
  const columns: DataTableColumn<TokenDto>[] = [
    {
      id: 'token', header: 'Token',
      cell: (t) => <TokenLinkCell token={t} onSelect={onSelect} />,
    },
    { id: 'mint', header: 'Mint', mono: true, cell: (t) => <span title={t.mint}>{shortAddress(t.mint)}</span> },
    { id: 'status', header: 'Status', cell: (t) => <TokenStatusBadge status={t.status} /> },
    { id: 'createdAt', header: 'Created', align: 'right', mono: true, cell: (t) => <span style={{ whiteSpace: 'nowrap' }} title={formatInstant(t.createdAt)}>{formatAge(t.createdAt, now)}</span> },
  ];
  return <DataTable rows={tokens} columns={columns} rowKey={(t) => t.mint} ariaLabel="Tokens" empty="No token here yet. They appear by themselves as they are created on Pump.fun." />;
}
