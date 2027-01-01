import type { Meta, StoryObj } from '@storybook/react-vite';
import { RETURNS } from '../utils/returns.fixtures';
import { ReturnCountsTable } from './ReturnCountsTable';

const meta = {
  title: 'Memecoin/ReturnCountsTable', component: ReturnCountsTable, args: { rows: RETURNS.rows, horizon: 300 },
} satisfies Meta<typeof ReturnCountsTable>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { horizon: 86_400 } };
