import type { Meta, StoryObj } from '@storybook/react-vite';
import { DataFreshnessBadge } from './DataFreshnessBadge';

const meta = {
  title: 'Memecoin/DataFreshnessBadge',
  component: DataFreshnessBadge,
} satisfies Meta<typeof DataFreshnessBadge>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Fresh: Story = { args: { stale: false, mock: false } };
export const Stale: Story = { args: { stale: true, mock: false } };
export const Mock: Story = { args: { stale: false, mock: true } };
