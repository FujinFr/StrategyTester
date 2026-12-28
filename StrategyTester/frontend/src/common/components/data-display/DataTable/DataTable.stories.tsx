import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from '../Badge/Badge';
import { DataTable, type DataTableColumn } from './DataTable';

interface Row { symbol: string; score: number; change: number }

const columns: DataTableColumn<Row>[] = [
  { id: 'symbol', header: 'Token', cell: (row) => row.symbol },
  { id: 'score', header: 'Score', align: 'right', mono: true, cell: (row) => row.score },
  { id: 'change', header: 'Var. 5 min', align: 'right', mono: true,
    cell: (row) => <Badge tone={row.change >= 0 ? 'up' : 'down'}>{`${row.change} %`}</Badge> },
];

const rows: Row[] = [
  { symbol: 'PEPE2', score: 71, change: 12.4 },
  { symbol: 'DOGWIF', score: 54, change: -3.1 },
  { symbol: 'MOON', score: 38, change: 0.6 },
];

const meta = {
  title: 'Design system/data-display/DataTable',
  component: DataTable<Row>,
  args: { columns, rows, rowKey: (row: Row) => row.symbol, ariaLabel: 'Tokens' },
} satisfies Meta<typeof DataTable<Row>>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** A click on « Score » sorts, largest first. */
export const Sortable: Story = {
  args: { columns: columns.map((column) => (column.id === 'score' ? { ...column, sortValue: (row: Row) => row.score } : column)) },
};
export const Empty: Story = { args: { rows: [], empty: 'Aucun token détecté' } };
