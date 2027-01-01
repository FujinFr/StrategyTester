import type { Meta, StoryObj } from '@storybook/react-vite';
import { HistoryOwnerContext } from '../context/history-owner';
import { crossoverRule } from '../utils/preset-strategies';
import SaveStrategy from './SaveStrategy';

const meta = {
  title: 'Backtest/SaveStrategy',
  component: SaveStrategy,
  args: { rule: crossoverRule(10, 30) },
  decorators: [(Story) => <HistoryOwnerContext.Provider value="storybook"><Story /></HistoryOwnerContext.Provider>],
} satisfies Meta<typeof SaveStrategy>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
