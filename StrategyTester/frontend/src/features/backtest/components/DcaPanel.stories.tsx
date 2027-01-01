import type { Meta, StoryObj } from '@storybook/react-vite';
import type { DcaResponse } from '../types';
import DcaPanel from './DcaPanel';

const meta = { title: 'Backtest/DcaPanel', component: DcaPanel } satisfies Meta<typeof DcaPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

const DAY = 86_400;
const curve: DcaResponse['curve'] = Array.from({ length: 365 }, (_, day) => {
  const invested: number = 100 * (Math.floor(day / 7) + 1);
  return { time: 1_767_225_600 + day * DAY, invested, value: invested * (1 + 0.25 * Math.sin(day / 60)) };
});
const result: DcaResponse = {
  invested: 5300, purchases: 53, curve,
  plan: { finalValue: 5012.4, totalReturnPct: -5.43, annualReturnPct: -10.62, worstLossPct: 24.8, averagePrice: 91_204.11 },
  lumpSum: { finalValue: 3820.9, totalReturnPct: -27.91, annualReturnPct: -27.91, worstLossPct: 41.2, averagePrice: 112_480.5 },
  funding: { strategy: { paid: 140.2, totalReturnPct: -8.07 }, buyAndHold: { paid: 260.7, totalReturnPct: -32.83 }, error: null },
};

export const Default: Story = { args: { result } };
export const TinyPriceNoFunding: Story = {
  args: {
    result: {
      ...result, plan: { ...result.plan, averagePrice: 0.00001234567, annualReturnPct: null },
      funding: { strategy: null, buyAndHold: null, error: 'Hyperliquid has no funding history before 2023-05-12.' },
    },
  },
};
