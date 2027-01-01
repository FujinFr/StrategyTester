import type { Meta, StoryObj } from '@storybook/react-vite';
import { RETURNS } from '../utils/returns.fixtures';
import { ReturnsTable } from './ReturnsTable';

const meta = {
  title: 'Memecoin/ReturnsTable', component: ReturnsTable, args: { rows: RETURNS.rows },
} satisfies Meta<typeof ReturnsTable>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { rows: [] } };
