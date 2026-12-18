import type { Meta, StoryObj } from '@storybook/react-vite';
import { PositionStatusBadge } from './PositionStatusBadge';

const meta = {
  title: 'Memecoin/PositionStatusBadge',
  component: PositionStatusBadge,
} satisfies Meta<typeof PositionStatusBadge>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = { args: { status: 'open' } };
export const Closed: Story = { args: { status: 'closed' } };
export const Unevaluable: Story = { args: { status: 'unevaluable' } };
