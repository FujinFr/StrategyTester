import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable, type DataTableFeatures } from './DataTable';

interface Row { symbol: string; score: number; change: number }

const columns: ColumnDef<DataTableFeatures, Row>[] = [
  { accessorKey: 'symbol', header: 'Token' },
  { accessorKey: 'score', header: 'Score' },
  { accessorKey: 'change', header: 'Var. 5 min' },
];

const meta = {
  title: 'Design system/data-display/DataTable',
  component: DataTable<Row>,
} satisfies Meta<typeof DataTable<Row>>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    columns,
    rows: [
      { symbol: 'PEPE2', score: 71, change: 12.4 },
      { symbol: 'DOGWIF', score: 54, change: -3.1 },
      { symbol: 'MOON', score: 38, change: 0.6 },
    ],
  },
};
export const Empty: Story = { args: { columns, rows: [], empty: 'Aucun token détecté' } };
