import type { Meta, StoryObj } from '@storybook/react-vite';
import { TokenStatusBadge } from './TokenStatusBadge';

const meta = {
  title: 'Memecoin/TokenStatusBadge',
  component: TokenStatusBadge,
} satisfies Meta<typeof TokenStatusBadge>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Rejected: Story = { args: { status: 'rejected' } };
export const Quarantined: Story = { args: { status: 'quarantined' } };
export const Watched: Story = { args: { status: 'watched' } };
export const PaperEligible: Story = { args: { status: 'paper_eligible' } };
