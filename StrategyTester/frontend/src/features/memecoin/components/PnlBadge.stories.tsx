import type { Meta, StoryObj } from '@storybook/react-vite';
import { PnlBadge } from './PnlBadge';

const meta = {
  title: 'Memecoin/PnlBadge',
  component: PnlBadge,
} satisfies Meta<typeof PnlBadge>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Gain: Story = { args: { lamports: '50000000' } };
export const Loss: Story = { args: { lamports: '-22000000' } };
export const BreakEven: Story = { args: { lamports: '0' } };
export const NoExitYet: Story = { args: { lamports: null } };
