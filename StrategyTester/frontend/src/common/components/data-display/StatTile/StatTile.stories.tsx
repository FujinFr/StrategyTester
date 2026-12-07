import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatTile } from './StatTile';

const meta = {
  title: 'Design system/data-display/StatTile',
  component: StatTile,
} satisfies Meta<typeof StatTile>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Positive: Story = { args: { label: 'Rendement total', value: '+42.10 %', delta: 42.1 } };
export const Negative: Story = { args: { label: 'Max drawdown', value: '-18.30 %', delta: -18.3 } };
export const Plain: Story = { args: { label: 'Trades', value: '128' } };
