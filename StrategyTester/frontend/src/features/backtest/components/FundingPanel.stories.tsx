import type { Meta, StoryObj } from '@storybook/react-vite';
import FundingPanel from './FundingPanel';

const meta = { title: 'Backtest/FundingPanel', component: FundingPanel } satisfies Meta<typeof FundingPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Paid: Story = {
  args: { funding: { strategy: { paid: 212.4, totalReturnPct: 10.38 }, buyAndHold: { paid: 464.9, totalReturnPct: -49.21 }, error: null } },
};
export const Received: Story = {
  args: { funding: { strategy: { paid: -27.94, totalReturnPct: 26.81 }, buyAndHold: { paid: 464.9, totalReturnPct: -49.21 }, error: null } },
};
export const Unknown: Story = {
  args: { funding: { strategy: null, buyAndHold: null, error: 'The funding history of these dates is long to read. Run the backtest again in a minute.' } },
};
