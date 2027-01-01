// MetaTable — one theme per row: how many tokens follow it, how many pumped, and a few of them.
import { Stack } from '@mui/material';
import { DataTable, type DataTableColumn } from '@/common/components';
import { formatNumber, NOT_A_NUMBER } from '@/common/utils/format';
import type { MetaDto } from '../types';
import { TokenLinkCell } from './TokenLinkCell';

export interface MetaTableProps {
  metas: MetaDto[];
  onSelect: (mint: string) => void;
}

export function MetaTable({ metas, onSelect }: MetaTableProps) {
  const columns: DataTableColumn<MetaDto>[] = [
    { id: 'word', header: 'Theme', cell: ({ word }) => <strong>{word}</strong> },
    {
      id: 'pumped', header: 'Price doubled', align: 'right', mono: true,
      cell: ({ pumped, judged }) => (judged === 0 ? NOT_A_NUMBER : `${pumped} of ${judged}`),
      sortValue: ({ pumped, judged }) => (judged === 0 ? null : pumped),
    },
    { id: 'creators', header: 'Creators', align: 'right', mono: true, cell: ({ creators }) => formatNumber(creators, 0), sortValue: ({ creators }) => creators },
    { id: 'tokens', header: 'Tokens', align: 'right', mono: true, cell: ({ tokens }) => formatNumber(tokens, 0), sortValue: ({ tokens }) => tokens },
    {
      id: 'examples', header: 'Examples',
      cell: ({ examples }) => (
        // a phone would squeeze the names to one word per line, and the rows would be mostly empty
        <Stack sx={{ minWidth: 220 }}>{examples.map((token) => <div key={token.mint}><TokenLinkCell token={token} onSelect={onSelect} /></div>)}</Stack>
      ),
    },
  ];
  return (
    <DataTable rows={metas} columns={columns} rowKey={({ word }) => word} ariaLabel="Themes"
      empty="No word is shared by three creators over these hours." />
  );
}
