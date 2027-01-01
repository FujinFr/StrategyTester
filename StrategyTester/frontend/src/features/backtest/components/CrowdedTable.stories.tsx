import type { Meta, StoryObj } from '@storybook/react-vite';
import CrowdedTable from './CrowdedTable';

const meta = { title: 'Backtest/CrowdedTable', component: CrowdedTable } satisfies Meta<typeof CrowdedTable>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ShortsPay: Story = {
  args: {
    coins: [
      { coin: 'BANANA', yearlyCostPct: 277, openInterestUsd: 1.4e6, daysToClose: 0.3, dayChangePct: 5.3 },
      { coin: 'FIL', yearlyCostPct: 65, openInterestUsd: 2.8e6, daysToClose: 4.7, dayChangePct: -0.7 },
      { coin: 'QUIET', yearlyCostPct: 51, openInterestUsd: 1.1e6, daysToClose: null, dayChangePct: null },
    ],
  },
};
export const Nothing: Story = { args: { coins: [] } };
