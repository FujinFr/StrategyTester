import type { Meta, StoryObj } from '@storybook/react-vite';
import { TokenStatusFilter } from './TokenStatusFilter';

const meta = {
  title: 'Memecoin/TokenStatusFilter',
  component: TokenStatusFilter,
  args: { onChange: () => undefined },
} satisfies Meta<typeof TokenStatusFilter>;
export default meta;

type Story = StoryObj<typeof meta>;

export const AllStatuses: Story = { args: { value: undefined } };
export const Quarantined: Story = { args: { value: 'quarantined' } };
